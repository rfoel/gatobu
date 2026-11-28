import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    watch: { ignored: ['**/.sst/**'] },
    // em desenvolvimento a API roda à parte (pnpm dev sobe os dois): o Vite repassa /v1 para ela
    proxy: { '/v1': { target: 'http://localhost:8787' } },
  },
});
