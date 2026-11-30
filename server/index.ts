// Servidor local (pnpm dev): só a API (/v1), na porta 8787; o Vite repassa /v1 para cá.
// Tudo em memória: reiniciar apaga contas e ranking. Sem email: o código de login aparece no terminal (e, com
// DEV_LOGIN_CODES=1, também na resposta, para a tela já vir preenchida).
import { createServer, IncomingMessage } from 'node:http';
import { createApp } from './app';
import { createApi } from './api';
import { consoleMailer } from './email';
import { MemoryStore } from './memory-store';

const PORT = Number(process.env.PORT) || 8787;
const app = createApp({ store: new MemoryStore(), mailer: consoleMailer, devCodes: process.env.DEV_LOGIN_CODES === '1', bots: true });
const api = createApi(app);

async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return chunks.length ? Buffer.concat(chunks).toString('utf8') : null;
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  try {
    const out = await api.http({
      method: req.method ?? 'GET',
      path: url.pathname,
      headers: req.headers as Record<string, string | undefined>,
      query: Object.fromEntries(url.searchParams),
      body: await readBody(req),
    });
    res.writeHead(out.status, out.headers).end(out.body);
  } catch (e) {
    console.error(e);
    res.writeHead(500).end();
  }
}).listen(PORT, () => console.log(`API do Gatobu em http://localhost:${PORT}/v1`));
