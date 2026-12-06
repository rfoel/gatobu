# Gatobu

Corrida sem fim: um gato montado num urubu voando por um bairro brasileiro. Irmão do Kaitenmate (`../kaitenmate`) e da
Retrucada (`../zap`), com o mesmo visual (cel shading e contorno, `src/toon.ts`): servem de referência para copiar e
adaptar, mas **nunca altere nada em `../kaitenmate` nem em `../zap`**. Ver o README (rodar, regras, estrutura).
Gerenciador de pacotes: **pnpm**.

- Português é a língua do jogo e do código (comentários, nomes de lojas, textos da tela).
- Textos e personagens: nada ofensivo. O cenário é um bairro comum (comércio, bar, mercadinho), sem estereótipo.
- Objeto novo na rua: cores chapadas com `col()`, montar uma vez e entrar em `pooled` (`src/props.ts`), senão a
  conta de desenhos por quadro dispara.
- Obstáculo novo: tamanho em `DIMS` (`src/rules.ts`), batendo com as alturas de voo em `src/sim.ts` (`Y_MID`, `Y_UP`,
  `Y_DOWN` e a caixa `HB`); o modelo (props ou tema) tem de caber nisso. Conferir que a fileira nunca fecha as três
  faixas (`pnpm test`).
- Servidor (`server/`): mesmo desenho da Retrucada (single-table pk/sk, `Store` em memória ou DynamoDB). A velocidade
  do jogo fica em `src/rules.ts` e o servidor usa a mesma conta (`maxDistance = distanceAt`): não duplique.
- Corrida (`src/rules.ts`, `src/sim.ts`): o servidor refaz cada corrida com a semente e os comandos. Nada ali pode
  usar `Math.random`, o tempo do quadro, `Math.exp`/`Math.sin` (variam entre navegadores) nem three.js; sorteio só
  com o `rand` da semente. Mudou a regra da corrida: as corridas abertas antes do deploy podem ser recusadas.
  Desenho, som e cenário ficam em `src/game.ts` e nos props, fora da `Sim`.
- Fase nova: arquivo próprio com os objetos e o `Theme` (molde e peças comuns em `src/fase.ts`, exemplo em
  `src/miami.ts`) e uma linha em `THEMES` (`src/themes.ts`), que já faz a aba do menu. Não mude a chave de uma fase
  que já existe (vai no `localStorage` e no analytics).
- Lojinha e missões (`src/shop.ts`, `src/missions.ts`): o servidor confere preço e posse por esse catálogo; não mude
  o `id` de um item já vendido.
- Produção em gatobu.com. O push na `main` lança a versão e faz o deploy (GitHub Actions, `rfoel/gatobu`, privado).

## Commits e versões
- Commits em [Conventional Commits](https://www.conventionalcommits.org): o semantic-release calcula a versão por eles
  no push para a `main` (`feat:` sobe o minor, `fix:` o patch; `chore:`, `refactor:`, `docs:`, `ci:`, `test:` não lançam).
- Não mexer na `version` do `package.json` à mão: o semantic-release cuida dela.
- Push na `main` vai para produção: só com o usuário pedindo.
