/// <reference path="./.sst/platform/config.d.ts" />

// Infra do Gatobu (SST v4, AWS sa-east-1): só o site estático, em play.rfoel.dev/gatobu. Não há servidor nem banco:
// o que é de quem joga fica no navegador. O hub e o roteador do play.rfoel.dev ficam no repositório rfoel.dev, que
// publica o id do roteador no parâmetro /play/router; aqui só entra uma rota nele.
export default $config({
  app(input) {
    return {
      name: 'gatobu',
      removal: input?.stage === 'production' ? 'retain' : 'remove',
      protect: input?.stage === 'production',
      home: 'aws',
      providers: {
        // conta pessoal (perfil "default"); no GitHub Actions as credenciais vêm do OIDC
        aws: { region: 'sa-east-1', profile: process.env.GITHUB_ACTIONS ? undefined : 'default' },
      },
    };
  },
  async run() {
    const isProd = $app.stage === 'production';
    const router = isProd ? sst.aws.Router.get('Play', aws.ssm.getParameterOutput({ name: '/play/router' }).value) : undefined;

    const site = new sst.aws.StaticSite('Web', {
      build: { command: 'pnpm build', output: 'dist' },
      // o mesmo caminho do BASE no vite.config.ts
      router: router && { instance: router, path: '/gatobu' },
    });

    // Deploy pelo GitHub Actions (OIDC): só jobs no environment "production" do rfoel/gatobu. O SST cria e muda todo
    // tipo de recurso, então o papel tem AdministratorAccess; quem protege é a confiança. O provedor OIDC do GitHub
    // já existe na conta.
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

    return { url: site.url, deployRole: deployRole?.arn };
  },
});
