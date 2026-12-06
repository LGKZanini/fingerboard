import { createSignalServer, DEFAULT_HOST, DEFAULT_PORT } from './server.js';

const host = process.env.HOST ?? DEFAULT_HOST;
const parsedPort = process.env.PORT !== undefined ? Number(process.env.PORT) : DEFAULT_PORT;
const port = Number.isInteger(parsedPort) && parsedPort >= 0 ? parsedPort : DEFAULT_PORT;

const signalServer = createSignalServer({ host, port });

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[signal-service] received ${signal}, shutting down...`);
  try {
    await signalServer.close();
    process.exit(0);
  } catch (err) {
    console.error('[signal-service] error during shutdown:', err);
    process.exit(1);
  }
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

signalServer
  .start()
  .then((bound) => {
    console.log(`signal-service listening on http://${bound.host}:${bound.port}`);
  })
  .catch((err) => {
    console.error('[signal-service] failed to start:', err);
    process.exit(1);
  });
