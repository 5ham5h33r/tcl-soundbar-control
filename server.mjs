import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const publicRoot = path.join(root, 'public');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

export function createServer() {
  return http.createServer(async (request, response) => {
    const headers = {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'bluetooth=(self), microphone=(self)',
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    };
    if (request.headers.host && !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.host)) {
      response.writeHead(403, headers).end('Local access only');
      return;
    }
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { ...headers, Allow: 'GET, HEAD' }).end();
      return;
    }
    try {
      const url = new URL(request.url, 'http://localhost');
      const name = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
      const filename = path.resolve(publicRoot, '.' + name);
      if (!filename.startsWith(publicRoot + path.sep) || name.includes('\\')) {
        response.writeHead(403, headers).end('Forbidden');
        return;
      }
      const body = await readFile(filename);
      response.writeHead(200, {
        ...headers,
        'Content-Type': types[path.extname(filename)] ?? 'application/octet-stream',
      });
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch {
      response.writeHead(404, headers).end('Not found');
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4173);
  createServer()
    .listen(port, '127.0.0.1', () => console.log('Soundbar Control: http://localhost:' + port))
    .on('error', (error) => {
      console.error(
        error.code === 'EADDRINUSE'
          ? 'Port is in use. Open http://localhost:' + port + ' or choose another PORT.'
          : error.message,
      );
      process.exitCode = 1;
    });
}
