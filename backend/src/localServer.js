import http from 'node:http';
import crypto from 'node:crypto';
import { handler } from './handlers/router.js';
import { seedDatabase } from './seed.js';

if (!process.env.USE_IN_MEMORY_DB) {
  process.env.USE_IN_MEMORY_DB = 'true';
}

const PORT = Number(process.env.PORT || 4000);

function toApiGatewayV2Event(req, rawBody) {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const queryStringParameters = {};
  for (const [k, v] of url.searchParams.entries()) {
    queryStringParameters[k] = v;
  }

  return {
    version: '2.0',
    routeKey: `${req.method} ${url.pathname}`,
    rawPath: url.pathname,
    rawQueryString: url.search.slice(1),
    headers: req.headers,
    queryStringParameters,
    requestContext: {
      http: {
        method: req.method,
        path: url.pathname,
      },
      requestId: crypto.randomUUID(),
      stage: '$default',
    },
    body: rawBody || undefined,
    isBase64Encoded: false,
  };
}

export function createLocalServer() {
  return http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', async () => {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      const event = toApiGatewayV2Event(req, rawBody);
      try {
        const result = await handler(event);
        const headers = result.headers || { 'Content-Type': 'application/json' };
        res.writeHead(result.statusCode || 200, headers);
        res.end(result.body || '');
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: { message: err.message } }));
      }
    });
  });
}

if (process.argv[1]?.endsWith('localServer.js')) {
  (async () => {
    if (process.env.SEED_ON_START !== 'false') {
      await seedDatabase();
    }
    const server = createLocalServer();
    server.listen(PORT, '127.0.0.1', () => {
      console.log(`WarmLink local API server listening on http://127.0.0.1:${PORT} (in-memory DB: ${process.env.USE_IN_MEMORY_DB})`);
    });
  })();
}
