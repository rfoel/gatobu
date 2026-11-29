# Gatobu

Corrida sem fim: um gato montado num urubu voando por um bairro brasileiro. Irmão do Kaitenmate (`../kaitenmate`) e da
Retrucada (`../zap`), com o mesmo visual (cel shading e contorno, `src/toon.ts`): servem de referência para copiar e
adaptar, mas **nunca altere nada em `../kaitenmate` nem em `../zap`**. Ver o README (rodar, regras, estrutura).
Gerenciador de pacotes: **pnpm**.

- Português é a língua do jogo e do código (comentários, nomes de lojas, textos da tela).
- Textos e personagens: nada ofensivo. O cenário é um bairro comum (comércio, bar, mercadinho), sem estereótipo.
- Objeto novo na rua: cores chapadas com `col()`, montar uma vez e entrar em `pooled` (`src/props.ts`), senão a
  conta de desenhos por quadro dispara.
- Obstáculo novo: definir `yMin`/`yMax` para bater com as alturas de voo em `src/game.ts` (`Y_MID`, `Y_UP`, `Y_DOWN`
  e a caixa `HB`), e conferir que a fileira nunca fecha as três faixas.
- Servidor (`server/`): mesmo desenho da Retrucada (single-table pk/sk, `Store` em memória ou DynamoDB). A velocidade
  do jogo fica em `src/rules.ts` e o servidor usa a mesma conta (`maxDistance = distanceAt`): não duplique.
- Percurso (`Course` em `src/rules.ts`): sorteie só com o `rand` da semente e pela distância da fileira, nunca com
  `Math.random` nem com o tempo do quadro, senão o desafio do dia deixa de ser igual para todos. `pnpm test` confere.
- Produção em gatobu.com. O push na `main` lança a versão e faz o deploy (GitHub Actions, `rfoel/gatobu`, privado).

## Commits e versões
- Commits em [Conventional Commits](https://www.conventionalcommits.org): o semantic-release calcula a versão por eles
  no push para a `main` (`feat:` sobe o minor, `fix:` o patch; `chore:`, `refactor:`, `docs:`, `ci:`, `test:` não lançam).
- Não mexer na `version` do `package.json` à mão: o semantic-release cuida dela.
- Push na `main` vai para produção: só com o usuário pedindo.
