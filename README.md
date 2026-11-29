# Gatobu

Um gato caramelo de óculos de aviador montado num urubu, voando pela rua de um bairro brasileiro: sobrado colorido,
boteco com mesa amarela na calçada, mercadinho, padaria, fiação embolada, bandeirinha e ipê. Corrida sem fim no
estilo dos jogos de desviar: troca de faixa, sobe ou dá um rasante, e pega os peixinhos.

Mesmo visual do Kaitenmate e da Retrucada (`../kaitenmate`, `../zap`): Three.js com cel shading (luz em duas
cores chapadas) e contorno fino por casco invertido, papel de aquarela por cima da tela, fontes Young Serif e Barlow.

## Rodando

```bash
pnpm install
pnpm dev        # jogo (http://localhost:5173) + API (porta 8787), os dois recarregam sozinhos
pnpm build      # confere os tipos (site, servidor e testes) e gera dist/
pnpm test       # testes (node:test): regras do percurso e corridas/ranking no servidor
```

No `pnpm dev` não sai email: o código de login aparece no terminal da API e já vem preenchido na tela
(`DEV_LOGIN_CODES=1`). Contas e ranking ficam na memória e somem ao reiniciar. Sem a API no ar, o jogo funciona
igual, só sem conta e ranking (os botões somem). O jogo fica em `window.gatobu` no console (para testar à mão).

## Conta e ranking

- **Entrar**: email → código de 6 números (vale 10 min) → nome (3 a 16 letras, números, ponto ou _; não muda depois).
  Sem senha. A sessão fica no navegador por um ano.
- **Ranking**: *Hoje* (dia no horário de Brasília), *Geral* e *Desafio* (só as corridas do desafio do dia), pela
  maior distância (peixinhos desempatam). O desafio também conta no *Hoje* e no *Geral*.
- **Corrida**: com conta, o jogo abre a corrida no servidor ao começar (`POST /v1/runs`) e fecha no fim com a
  distância e os peixinhos. O servidor recusa distância impossível para o tempo que passou (mesma conta de
  velocidade do jogo, `maxDistance` em `server/app.ts`) e peixinho demais para a distância. Isso barra o grosso, mas
  não uma trapaça bem feita (o jogo roda no navegador); para isso seria preciso refazer a corrida no servidor a
  partir de um seed e dos comandos, como a Retrucada faz com as partidas.

### Email de login

O email com o código (OTP) é feito em [React Email](https://react.email), no mesmo papel de cupom do jogo:
`server/emails/login-code.tsx`, com uma versão em texto simples junto. O logo vem de `public/email/logo.png`
(cliente de email não mostra SVG nem fonte da web); sem `SITE_URL` (antes de ter domínio), o nome sai em texto.

```bash
pnpm emails     # pré-visualização em http://localhost:3001 (recarrega ao salvar)
```

## Produção (AWS, SST v4)

Infra em `sst.config.ts`, no molde da Retrucada (região `sa-east-1`): site estático (S3 + CloudFront), API Gateway
HTTP + Lambda (`server/lambda.ts`), uma tabela DynamoDB com o índice `Leaderboard` e SES para o login.
Domínio **gatobu.com** (zona no Route 53 da conta): site em `gatobu.com` (o `www` redireciona), API em
`api.gatobu.com`, emails de login de `noreply@gatobu.com`.

O deploy é feito pelo GitHub Actions a cada push na `main` (`.github/workflows/release.yml`, repositório privado
`rfoel/gatobu`): confere o build, lança a versão e sobe para produção com o papel `DeployRole` (OIDC, só o environment
`production` do repositório; o ARN fica na variável `AWS_DEPLOY_ROLE` desse environment). À mão, se precisar:

```bash
pnpm run deploy     # = sst deploy --stage production ("pnpm deploy" sozinho é um comando do pnpm)
```

## Versões

As versões saem sozinhas pelo [semantic-release](https://semantic-release.gitbook.io) no push para a `main`
(`release.config.js`), com o número calculado pelos commits ([Conventional Commits](https://www.conventionalcommits.org)):

- `feat: ...` → `0.x+1.0`; `fix: ...` → `0.x.y+1`; `BREAKING CHANGE` no corpo → `1.0.0`.
- `chore:`, `refactor:`, `docs:`, `ci:`, `test:`… não lançam versão (o deploy acontece igual).

Ao lançar, ele sobe o `package.json`, cria a tag `v0.x.y` e o Release no GitHub com as notas tiradas dos commits.

## Como se joga

| Tecla | Toque | O que faz |
|---|---|---|
| ← → (A D) | arrastar para o lado | troca de faixa |
| ↑ (W, espaço) | arrastar para cima | sobe: passa por cima de kombi, barraca de feira, carrinho de pipoca, caçamba |
| ↓ (S) | arrastar para baixo | rasante: passa por baixo de varal de lençol e faixa de pano |
| Esc, P | botão ⏸ | pausa |

- **Ônibus** só desviando de faixa. Ônibus e kombis às vezes vêm andando na sua direção.
- Bater de frente acaba a corrida. Esbarrar de lado (trocando de faixa para cima de algo) devolve você para a faixa
  de antes e dá um susto; outro esbarrão nos 7 segundos seguintes acaba a corrida.
- **Peixinhos** contam pontos. A **lata de sardinha** é um ímã: puxa os peixinhos por 10 segundos. O **capacete**
  aguenta uma batida (de frente ou de lado) e fica até ser usado.
- A velocidade sobe de 14 para 32 nos primeiros 2,5 minutos e depois continua subindo devagar. Os primeiros 260 m
  são o aquecimento: uma coisa por fileira, nada andando e mais espaço entre as fileiras.
- **Primeira corrida**: três fileiras de tutorial (ônibus no meio, três barracas, três varais). A dica aparece na
  hora do gesto e o jogo fica em câmera lenta até a pessoa fazer. Passou das três, não aparece mais
  (`gatobu:tutorial` no `localStorage`).
- **Desafio do dia**: o mesmo percurso para todo mundo no dia (semente tirada da data de Brasília), com ranking
  próprio. O melhor do dia neste navegador aparece no botão do menu.
- **Compartilhar**, no fim da corrida: abre o menu de compartilhar do aparelho com os metros e o link (onde não
  tem, copia o texto). No Android o celular vibra no esbarrão e na batida.
- O recorde (metros e peixinhos) fica no navegador.

## Estrutura

- `src/rules.ts` — regras puras, sem three.js: a velocidade (`speedAt`, `distanceAt`, `timeAt`), o sorteio com
  semente (o desafio do dia) e o `Course`, que planeja cada fileira (o que vai em cada faixa, o que anda, peixinhos,
  poderes, tutorial e aquecimento). Tudo depende só da semente e da distância, nunca do tempo de cada quadro.
  O servidor usa a mesma conta de velocidade para conferir as corridas.
- `src/game.ts` — o jogo: o urubu fica parado em z = 0 e o bairro (grupo `world`) anda para +z. Gera prédios,
  postes e calçada dos dois lados, monta as fileiras que o `Course` planeja, os peixinhos, colisão, dicas e câmera.
- `src/rider.ts` — o gato e o urubu, com as asas, o rabo e o lenço animados.
- `src/shapes.ts` — as formas com que os dois são modelados (as mesmas dos personagens da Retrucada): seção que
  anda por um caminho mudando de tamanho, membro dobrado com a quina redonda e superfície dada por função.
- `src/props.ts` — tudo o que aparece na rua: prédios, poste e fiação, árvore, orelhão, mesa de bar, lixeira,
  bandeirinhas, os obstáculos, peixinho, lata, capacete, nuvem, pipa e morro. No fim, `pooled`: protótipos prontos que são clonados.
- `src/textures.ts` — texturas desenhadas em canvas: asfalto, calçada, fachadas (porta de aço, letreiro, janela com
  grade, laje de tijolinho), toldo, faixa, lençol, letreiro do ônibus, e o papel da tela. Os nomes das lojas ficam em `SHOPS`.
- `src/toon.ts` — cel shading e contorno (igual aos irmãos), mais `bake`/`compact`: juntam as pecinhas de cada objeto
  numa malha só (as de cor chapada com cor por vértice), o que deixa a cena em poucas centenas de desenhos por quadro.
- `src/audio.ts` — efeitos e um batuque de samba feitos na hora com Web Audio (sem arquivos de som).
- `src/main.ts` — telas, placar, teclado e toque (arrastar em qualquer lugar da tela, menos nos botões),
  compartilhar e vibração.
- `src/analytics.ts` — eventos no Pegada: `jogo_carregado` (com o tempo até abrir), `corrida_iniciada`,
  `corrida_terminada` (com obstáculo, faixa e altura da batida, modo e tutorial), `tutorial_concluido`,
  `compartilhou`, `erro_ao_carregar`, mais os da conta.
- `test/` — testes com `node:test` (`pnpm test`, também no CI antes do build).
- `src/account.ts`, `src/net.ts` — janelas de entrar, ranking e conta; conversa com a API.
- `server/` — API (`api.ts`), contas, corridas e ranking (`app.ts`), armazenamento em memória (dev) ou DynamoDB
  (produção), email de login (`email.ts`), servidor local (`index.ts`) e Lambda (`lambda.ts`).
- `public/` — favicon e ícones (`apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, tirados do `favicon.svg`),
  `site.webmanifest`, `robots.txt`, `sitemap.xml` e `og.jpg`, a prévia ao compartilhar (1200×630, abaixo de 300 KB
  para o WhatsApp mostrar). A prévia é um cupom do Mercadinho do Urubu (as classes `.cupom` do jogo) sobre um print
  da cena do menu, com a câmera mais perto do urubu; mudou o gato ou o urubu, vale tirar outra. As metatags (Open
  Graph, Twitter, JSON-LD) ficam no `index.html`.
- Fontes: Luckiest Guy no logo, nos botões e nos títulos; Space Mono no papel dos cupons. O logo do email
  (`public/email/logo.png`) é o nome em Luckiest Guy em PNG, porque cliente de email não carrega fonte da web.

### Desempenho

Cada objeto da rua é montado uma vez, "assado" (`bake`) e depois só clonado (`proto`), que compartilha geometria e
material. Materiais de uma cor só vêm de `col()`; ao assar, eles viram cor por vértice num material único. Quem cria
objeto novo deve usar `col()` para as cores chapadas e entrar em `pooled`.

## Próximas fases

A fase de agora é o **bairro**. As próximas (Rio, São Paulo, praia) ficam marcadas como "em breve" no menu. Para
fazer uma: separar em `props.ts`/`textures.ts` o que é do bairro (lojas, paredes, obstáculos, céu e morros) num tema,
e deixar `Game` receber o tema.
