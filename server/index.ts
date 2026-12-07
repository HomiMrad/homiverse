import { networkInterfaces } from 'node:os';
import { createApp } from './app.ts';
import { openDb } from './db.ts';
import { log } from './log.ts';

try { process.loadEnvFile(); } catch { /* no .env file */ }
// Render tells the service its public address
if (!process.env.PUBLIC_URL && process.env.RENDER_EXTERNAL_URL) process.env.PUBLIC_URL = process.env.RENDER_EXTERNAL_URL;
process.on('unhandledRejection', (e) => log('error', 'unhandled rejection', { error: String((e as Error)?.stack ?? e) }));
process.on('uncaughtException', (e) => { log('error', 'uncaught exception', { error: String(e.stack ?? e) }); process.exit(1); });

const db = await openDb();
const { http, firstCode, close } = await createApp(db);
const port = Number(process.env.PORT ?? 3000);
http.listen(port, () => {
  log('info', 'HOMIverse is running', { port, database: db.kind });
  const ips = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i!.address);
  console.log(`\n  HOMIverse\n\n  On this computer:        http://localhost:${port}${ips.length ? `\n  On the same Wi-Fi:       ${ips.map((i) => `http://${i}:${port}`).join('  ')}` : ''}`);
  if (firstCode) console.log(`\n  Administrator code:      ${firstCode}\n  Write it down now. It is shown only once. Administration: /admin`);
  console.log('');
});
let stopping = false;
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { if (stopping) return; stopping = true; setTimeout(() => process.exit(0), 8000).unref(); close().finally(() => process.exit(0)); });
