/// <reference path="./.sst/platform/config.d.ts" />

// Infra do Gatobu (SST v4, AWS sa-east-1, serverless), no mesmo molde da Retrucada:
// - site estático (S3 + CloudFront)
// - API HTTP (/v1: contas, corridas, ranking) em API Gateway + Lambda (server/lambda.ts)
// - uma tabela DynamoDB (layout das chaves em server/app.ts), com TTL e o índice Leaderboard
// - emails de login pelo Amazon SES, de noreply@DOMAIN
//
// Domínio: gatobu.com (zona no Route 53 desta conta). O site fica em DOMAIN (www redireciona), a API em api.DOMAIN e o
// SES manda o código de login de noreply@DOMAIN. Com DOMAIN = '', tudo volta para os endereços da AWS e o login não
// manda email (o código só aparece no log da Lambda).
const DOMAIN = 'gatobu.com';

export default $config({
  app(input) {
    return {
      name: 'gatobu',
      removal: input?.stage === 'production' ? 'retain' : 'remove',
      protect: input?.stage === 'production',
      home: 'aws',
      providers: {
        aws: { region: 'sa-east-1', profile: process.env.GITHUB_ACTIONS ? undefined : 'default' },
      },
    };
  },
  async run() {
    const isProd = $app.stage === 'production';

    const table = new sst.aws.Dynamo('Table', {
      fields: { pk: 'string', sk: 'string', lb: 'string', rating: 'number' },
      primaryIndex: { hashKey: 'pk', rangeKey: 'sk' },
      // rankings: lb = "ALL" (geral) ou "DAY#<data>" (do dia), ordenados pela nota
      globalIndexes: { Leaderboard: { hashKey: 'lb', rangeKey: 'rating' } },
      ttl: 'expiresAt',
      // Teto de vazão contra abuso (o pico real é ~1 leitura e ~1 escrita por segundo): passou, a chamada falha em vez de cobrar
      transform: {
        table: (args) => {
          args.onDemandThroughput = { maxReadRequestUnits: 500, maxWriteRequestUnits: 100 };
        },
      },
    });

    const email = DOMAIN ? (isProd ? new sst.aws.Email('Email', { sender: DOMAIN }) : sst.aws.Email.get('Email', DOMAIN)) : null;

    // sem o CORS do API Gateway: ele não responde à origem "null" do frame da Cassette; a Lambda manda os cabeçalhos
    // (server/api.ts) e responde o OPTIONS pela rota $default. Não basta `cors: false`: o SST manda um CORS vazio, e
    // com qualquer CORS ligado o API Gateway joga fora os cabeçalhos da Lambda. Por isso o transform tira o bloco todo.
    const api = new sst.aws.ApiGatewayV2('Api', {
      domain: isProd && DOMAIN ? `api.${DOMAIN}` : undefined,
      transform: {
        api: (args) => {
          delete args.corsConfiguration;
        },
        // Limite de requisições para todos os clientes juntos (não por IP), contra abuso: o pico real é ~4 por segundo
        stage: (args) => {
          args.defaultRouteSettings = { throttlingRateLimit: 50, throttlingBurstLimit: 100 };
        },
      },
    });
    api.route('$default', {
      handler: 'server/lambda.handler',
      runtime: 'nodejs22.x',
      memory: '512 MB',
      timeout: '10 seconds',
      // No máximo 100 execuções ao mesmo tempo (o pico real é 31): segura o custo se alguém martelar a API
      concurrency: { reserved: 100 },
      link: [table, ...(email ? [email] : [])],
      // SITE_URL: de onde o email puxa o logo (public/email/logo.png)
      environment: DOMAIN ? { MAIL_FROM: `Gatobu <noreply@${DOMAIN}>`, SITE_URL: `https://${DOMAIN}` } : {},
    });

    const site = new sst.aws.StaticSite('Web', {
      build: { command: 'pnpm build:web', output: 'dist' },
      domain: isProd && DOMAIN ? { name: DOMAIN, redirects: [`www.${DOMAIN}`] } : undefined,
      environment: { VITE_API_URL: api.url },
    });

    // Deploy pelo GitHub Actions (OIDC): só jobs no environment "production" do rfoel/gatobu (repositório privado).
    let deployRole: aws.iam.Role | undefined;
    if (isProd) {
      const github = aws.iam.getOpenIdConnectProviderOutput({ url: 'https://token.actions.githubusercontent.com' });
      deployRole = new aws.iam.Role('DeployRole', {
        description: 'Gatobu production deploys (GitHub Actions, rfoel/gatobu, production environment)',
        maxSessionDuration: 3600,
        assumeRolePolicy: github.arn.apply((arn) =>
          JSON.stringify({
            Version: '2012-10-17',
            Statement: [
              {
                Effect: 'Allow',
                Principal: { Federated: arn },
                Action: 'sts:AssumeRoleWithWebIdentity',
                Condition: {
                  StringEquals: {
                    'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
                    'token.actions.githubusercontent.com:sub': 'repo:rfoel@19496473/gatobu@1475848586:environment:production',
                  },
                },
              },
            ],
          }),
        ),
      });
      new aws.iam.RolePolicyAttachment('DeployAdmin', { role: deployRole.name, policyArn: 'arn:aws:iam::aws:policy/AdministratorAccess' });
    }

    return { site: site.url, api: api.url, deployRole: deployRole?.arn };
  },
});
