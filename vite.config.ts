import { defineConfig, type Plugin } from 'vite';
import { rmSync } from 'node:fs';

// O jogo mora em play.rfoel.dev/gatobu/ (o hub fica no repositório rfoel.dev). No dev, na raiz.
const BASE = '/gatobu/';

// Build da Cassette (cassette.gg, `pnpm build:cassette`, sai em dist-cassette): o jogo roda num frame deles, em
// caminho próprio por build. Por isso caminhos relativos, o script deles primeiro no <head>, sem service worker e sem
// as tags do site (canonical, manifest, prévia).
function cassette(): Plugin {
  let outDir = '';
  return {
    name: 'gatobu-cassette',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    transformIndexHtml(html) {
      return html
        .replace('<head>', '<head>\n    <script src="https://cassette.gg/sdk/v2-shim.js"></script>')
        .replace(/\s*<link rel="(canonical|apple-touch-icon|manifest)"[^>]*>/g, '')
        .replace(/\s*<meta (property="og:|name="twitter:)[^>]*>/g, '')
        .replaceAll('"/favicon.svg"', '"./favicon.svg"');
    },
    closeBundle() {
      for (const f of ['sw.js', 'site.webmanifest', 'og.jpg']) rmSync(`${outDir}/${f}`, { recursive: true, force: true });
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  base: command === 'build' ? BASE : '/',
  ...(mode === 'cassette' ? { base: './', build: { outDir: 'dist-cassette' }, plugins: [cassette()] } : {}),
  server: {
    watch: { ignored: ['**/.sst/**'] },
  },
}));
