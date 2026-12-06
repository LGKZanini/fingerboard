import { createServer } from 'node:http';
import { DSP_VERSION } from '@fingerboard/dsp';
import { PROTOCOL_VERSION } from '@fingerboard/protocol';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 8787);

const server = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        status: 'ok',
        service: 'signal-service',
        protocolVersion: PROTOCOL_VERSION,
        dspVersion: DSP_VERSION,
      }),
    );
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not Found' }));
});

server.listen(port, host, () => {
  console.log(`signal-service listening on http://${host}:${port}`);
});
