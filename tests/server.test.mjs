import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer } from '../server.mjs';
test('serves only public assets on the loopback server, with browser security headers', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const page = await fetch(base);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('permissions-policy'), /bluetooth=\(self\)/);
    assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.match(await page.text(), /TCL S55H/);
    assert.equal((await fetch(base + '/.research/com.tcl.tclhome.apk')).status, 404);
    assert.equal((await fetch(base + '/%2e%2e%2fpackage.json')).status, 403);
    assert.equal((await fetch(base, { method: 'POST' })).status, 405);
    const hostStatus = await new Promise((resolve, reject) => {
      const request = http.get(base, { headers: { Host: 'example.com' } }, (response) => {
        response.resume();
        resolve(response.statusCode);
      });
      request.on('error', reject);
    });
    assert.equal(hostStatus, 403);
    assert.equal((await fetch(base + '/app.js', { method: 'HEAD' })).status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
