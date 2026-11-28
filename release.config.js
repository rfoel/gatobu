// semantic-release (workflow Release, a cada push na main): o número da versão vem dos commits
// (feat: → 0.x+1.0, fix: → 0.x.y+1, BREAKING CHANGE → 1.0.0; chore:, refactor:, docs:… não lançam).
// As notas do Release no GitHub saem das mensagens dos commits.
export default {
  branches: ['main'],
  plugins: [
    '@semantic-release/commit-analyzer',
    '@semantic-release/release-notes-generator',
    ['@semantic-release/npm', { npmPublish: false }],
    [
      '@semantic-release/git',
      {
        assets: ['package.json'],
        message: 'chore(release): ${nextRelease.version} [skip ci]',
      },
    ],
    ['@semantic-release/github', { successComment: false, failComment: false }],
  ],
};
