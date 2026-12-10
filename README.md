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
- **Bots no ranking** (`server/bots.ts`): uns 25 jogadores de mentira, cada um com nível, horário preferido e
  chance de jogar e de fazer o desafio no dia. Não ficam na tabela: as corridas de cada um saem de uma semente (nome
  e dia) e vão "terminando" ao longo do dia, então o *Hoje* e o *Desafio* enchem e mudam com a hora, e o *Geral* é o
  melhor deles desde o lançamento (vão melhorando um pouco com os dias; nenhum passa de 2 km). Entram na posição de quem joga, e ninguém pode
  escolher o nome de um bot. Ligados no `pnpm dev` e na Lambda (`bots: true`); fora nos testes do servidor.
- **Corrida conferida**: com conta, o jogo abre a corrida no servidor ao começar (`POST /v1/runs`), que sorteia a
  semente do percurso (no desafio, a do dia). No fim o jogo manda só os comandos (passo e gesto) e o servidor
  **refaz a corrida** com a mesma `Sim` do jogo (`src/sim.ts`): vale a distância e os peixinhos que deram lá, não o
  que o navegador disse. Corrida com mais passos do que o tempo que passou (acelerada) ou com comandos que não
  fecham é recusada. Sem resposta do servidor em 2,5 s, a corrida sai fora do ranking.
- **Missões do dia**: três por dia, as mesmas para todo mundo (`src/missions.ts`). Com conta, cada missão cumprida
  dá peixinhos de prêmio (contados no servidor, a partir da corrida refeita); sem conta, o andamento fica no
  navegador, sem prêmio.
- **Lojinha**: enfeites (pelagem do gato, lenço, lente dos óculos, chapéu, cor do urubu; o gato e o urubu dourados são de ouro
  de verdade, metal com brilho e reflexo) comprados com os peixinhos pegos mais os
  prêmios (`src/shop.ts`). Só com conta: o saldo e o que já é seu ficam no servidor, e a compra confere que ninguém
  gastou o mesmo peixinho ao mesmo tempo.
  Também vende o **capacete** (150 peixinhos, um por vez): a próxima corrida já começa com ele. O servidor gasta o
  capacete quando a corrida abre e refaz a corrida com ele.
- **Dias seguidos** no desafio do dia: com conta, no servidor; sem conta, no navegador.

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

### Cassette (cassette.gg)

O jogo também está na Cassette, em https://cassette.gg/g/gatobu. Lá ele roda num frame sem origem (`null`), com o
`localStorage` deles: por isso o CORS da API é feito pela Lambda (`server/api.ts`), não pelo API Gateway. O build é
à parte e não vai pelo push na `main`:

```bash
pnpm build:cassette  # gera gatobu-cassette.zip (caminhos relativos, script da Cassette, sem service worker, API do .env.cassette)
```

A ficha da loja (textos em inglês) fica em `cassette/metadata.json` e as imagens em `cassette/media/` (vão no zip).
O `cassette/cassette.json` declara o ranking de vitrine `recorde` (metros), que aparece na página da loja: o jogo
manda a corrida para ele só depois que o nosso servidor a refez e aceitou (`showcase` em `src/main.ts`). O ranking
que vale continua sendo o nosso. Lá, o jogador precisa estar logado na Cassette; sem isso, o recorde fica guardado
e vai junto na próxima corrida aceita.
A cada versão nova, o job `cassette` do Release sobe o zip depois do deploy
(`POST https://cassette.gg/v1/games/gatobu/builds`, com a chave de agente do estúdio no secret `CASSETTE_AGENT_KEY`; a
chave vale 180 dias desde o último uso). O passo a passo está em https://cassette.gg/agents/guide.md.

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
| ↑ (W, espaço) | arrastar para cima | sobe: passa por cima de kombi, barraca de feira, carrinho de pipoca, caçamba, moto, bicicleta, carro de som |
| ↓ (S) | arrastar para baixo | rasante: passa por baixo de varal de lençol e faixa de pano |
| Esc, P | botão ⏸ | pausa |

- **Ônibus** só desviando de faixa. Ônibus, kombis, motos de entregador, bicicletas e carros de som às vezes vêm
  andando na sua direção (os três novos aparecem mais conforme a corrida esquenta).
- Bater de frente acaba a corrida. Esbarrar de lado (trocando de faixa para cima de algo) devolve você para a faixa
  de antes e dá um susto; outro esbarrão nos 7 segundos seguintes acaba a corrida.
- **Peixinhos** contam pontos. A **lata de sardinha** é um ímã: puxa os peixinhos por 10 segundos. O **capacete**
  aguenta uma batida (de frente ou de lado) e fica até ser usado. No percurso ele é raro: nunca antes de 110
  fileiras (uns 3,5 km) nem a menos de 110 fileiras do anterior.
- A velocidade sobe de 14 para 32 nos primeiros 2,5 minutos e depois continua subindo devagar. Os primeiros 260 m
  são o aquecimento: uma coisa por fileira, nada andando e mais espaço entre as fileiras.
- **Primeira corrida**: três fileiras de tutorial (ônibus no meio, três barracas, três varais). A dica aparece na
  hora do gesto e o jogo fica em câmera lenta até a pessoa fazer. Passou das três, não aparece mais
  (`gatobu:tutorial` no `localStorage`).
- **Desafio do dia**: o mesmo percurso para todo mundo no dia (semente tirada da data de Brasília), com ranking
  próprio. O melhor do dia neste navegador aparece no botão do menu.
- **Fases**: *Bairro*, *Praia* (avenida beira-mar: prédios de um lado; calçadão de ondas, coqueiros, quiosques,
  guarda-sóis e o mar do outro), *São Paulo* (prédios do centro e os marcos da cidade, cada um uma vez por corrida)
  e *Miami* (hotéis art déco com néon de um lado; gramado com palmeiras, guaritas de salva-vidas e o mar do outro).
  A corrida é a mesma; muda o cenário e a cara de alguns obstáculos (barraca de coco, conversível, faixa…).
- **Hora do dia**: entardecer (17h às 19h) e noite pela hora de Brasília, com os postes e faróis acesos; chuva em
  algumas corridas. Só desenho: não muda a corrida.
- **Compartilhar**, no fim da corrida: o cupom vira imagem (1080 × 1350) e vai pelo menu de compartilhar do aparelho
  (`src/share.ts`); onde não dá imagem, vai o texto, e onde não tem menu, copia. No Android o celular vibra no
  esbarrão, na batida e na missão cumprida.
- **Ajustes**: botões ← ↑ ↓ → na tela (para quem não quer arrastar), menos movimento (sem tremer nem piscar; liga
  sozinho com o "reduzir movimento" do sistema), céu conforme a hora e chuva.
- **Feedback**: o link *Mandar feedback*, nos Ajustes, abre o widget do Pegada (`f.js`, sem botão flutuante para não
  ficar por cima do jogo), com conversa: a resposta aparece ali mesmo. Vai junto o nome da conta, a fase e a tela;
  com conta, o email já vem preenchido. Textos e cor ficam no Pegada (formulário "Feedback").
- **App**: dá para instalar na tela inicial e abre sem internet (`public/sw.js`; sem rede somem só conta e ranking).
- O recorde (metros e peixinhos) fica no navegador.

## Estrutura

- `src/rules.ts` — regras puras, sem three.js: a velocidade (`speedAt`, `distanceAt`, `timeAt`), o sorteio com
  semente (o desafio do dia), o tamanho de cada obstáculo para a colisão (`DIMS`) e o `Course`, que planeja cada
  fileira (o que vai em cada faixa, o que anda, peixinhos, poderes, tutorial e aquecimento).
- `src/sim.ts` — a corrida sem desenho, em passos fixos de 1/60 s: voo, fileiras, peixinhos, poderes, colisão e
  dicas. O jogo roda e desenha; o servidor roda de novo (`replay`) para conferir. Só conta que sai igual em todo
  motor de JavaScript (+ − × ÷ e raiz; o `e^-x` é por série, o arco dos peixinhos é tabela).
- `src/game.ts` — o jogo na tela: o urubu fica parado em z = 0 e a rua (grupo `world`) anda para +z. Desenha o
  que a `Sim` decide (com o scroll interpolado entre os passos), mais o cenário do tema, a câmera (que dá a volta
  por fora do urubu ao sair do menu), a hora do dia e a chuva.
- `src/fase.ts` — o molde de uma fase (`Theme`) e as peças que todas usam (pool com posição, fachada pintada,
  prédios ao longe). Cada fase fica num arquivo com os objetos dela e o `Theme` no fim: `src/bairro.ts` (os objetos
  estão em `src/props.ts`), `src/beach.ts`, `src/saopaulo.ts`, `src/miami.ts`. `src/themes.ts` é a lista, na ordem
  das abas do menu.
- `src/shop.ts`, `src/missions.ts` — catálogo da lojinha e missões/dias seguidos, usados pelo jogo e pelo servidor.
- `src/panels.ts` — janelas de missões, lojinha e ajustes. `src/share.ts` — a imagem do cupom.
  `src/paper.ts` — o papel da tela (fora de `textures.ts` para o menu abrir antes do three.js).
- `src/rider.ts` — o gato e o urubu, com as asas, o rabo e o lenço animados, nas cores do visual da lojinha e com
  o chapéu (boné, palha, coroa).
- `src/shapes.ts` — as formas com que os dois são modelados (as mesmas dos personagens da Retrucada): seção que
  anda por um caminho mudando de tamanho, membro dobrado com a quina redonda e superfície dada por função.
- `src/props.ts` — tudo o que aparece na rua: prédios, poste e fiação, árvore, orelhão, mesa de bar, lixeira,
  bandeirinhas, os obstáculos, peixinho, lata, capacete, nuvem, pipa e morro. No fim, `pooled`: protótipos prontos que são clonados.
- `src/textures.ts` — texturas desenhadas em canvas: asfalto, calçada, fachadas (porta de aço, letreiro, janela com
  grade, laje de tijolinho), toldo, faixa, lençol e letreiro do ônibus. Os nomes das lojas ficam em `SHOPS`.
- `src/toon.ts` — cel shading e contorno (igual aos irmãos), mais `bake`/`compact`: juntam as pecinhas de cada objeto
  numa malha só (as de cor chapada com cor por vértice), o que deixa a cena em poucas centenas de desenhos por quadro.
- `src/audio.ts` — efeitos e um batuque de samba feitos na hora com Web Audio (sem arquivos de som).
- `src/main.ts` — telas, placar, teclado e toque (arrastar em qualquer lugar da tela, menos nos botões),
  compartilhar e vibração.
- `src/analytics.ts` — eventos no Pegada: `jogo_carregado` (com o tempo até abrir), `corrida_iniciada`,
  `corrida_terminada` (com obstáculo, faixa e altura da batida, modo, fase e tutorial), `tutorial_concluido`,
  `compartilhou`, `feedback_aberto`, `missoes_abertas`, `loja_aberta`, `loja_comprou`, `fase_escolhida`, `ajuste_mudou`,
  `erro_ao_carregar`, mais os da conta.
- `test/` — testes com `node:test` (`pnpm test`, também no CI antes do build). `test/bot.ts` é um piloto automático
  que joga de verdade para gerar corridas com comandos (o servidor refaz e confere).
- `src/account.ts`, `src/net.ts` — janelas de entrar, ranking e conta; conversa com a API.
- `server/` — API (`api.ts`), contas, corridas e ranking (`app.ts`), bots do ranking (`bots.ts`), armazenamento em memória (dev) ou DynamoDB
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

Prontas: **bairro**, **praia**, **São Paulo** e **Miami**. Falta o Rio. Para fazer uma:

1. Um arquivo novo (copie `src/miami.ts`, o exemplo mais curto) com os objetos e, no fim, o `Theme`: calçada e chão
   de cada lado, `block` (o próximo pedaço de cada lado da rua), e o que mais quiser: peças fixas (`statics`),
   fundo (`hills`, `backdrop`), postes e bandeirinhas, e `obstacles` com outra cara para os obstáculos (no mesmo
   tamanho de `DIMS`; a faixa só precisa dos recados: `P.faixa(RECADOS)`).
2. A fase em `THEMES` (`src/themes.ts`). A aba do menu sai daí, com o `name` do `Theme`; a chave vai no
   `localStorage` e no analytics.
3. Néon ou janela que acende à noite: um `glow()` com `userData.neon = true` no objeto.
