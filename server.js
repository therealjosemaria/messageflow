import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import handler from './api/message.js';

const root = fileURLToPath(new URL('./public/', import.meta.url));
const files = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
const server = createServer(async (req, res) => {
  if (req.url === '/api/message') {
    res.status = code => { res.statusCode = code; return res; };
    res.json = data => { res.end(JSON.stringify(data)); return res; };
    return handler(req, res);
  }
  const file = files[req.url];
  if (!file || req.method !== 'GET') { res.writeHead(404).end(); return; }
  try {
    const body = await readFile(root + file[0]);
    res.writeHead(200, { 'Content-Type': file[1] + '; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
    res.end(body);
  } catch { res.writeHead(500).end(); }
});
const port = Number(process.env.PORT || 3000);
server.listen(port, '127.0.0.1', () => process.stdout.write(`http://127.0.0.1:${server.address().port}\n`));
