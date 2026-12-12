import { InputError, runPipeline } from '../lib/pipeline.js';

const MAX_BYTES = 4096;

async function readBody(req) {
  const declared = Number(req.headers?.['content-length'] || 0);
  if (!Number.isFinite(declared) || declared < 0 || declared > MAX_BYTES) throw new InputError('Request is too large.');
  if (req.body !== undefined) {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (Buffer.byteLength(raw) > MAX_BYTES) throw new InputError('Request is too large.');
    try { return JSON.parse(raw); } catch { throw new InputError('Request must contain valid JSON.'); }
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new InputError('Request is too large.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new InputError('Request must contain valid JSON.'); }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  if (!String(req.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) return res.status(415).json({ error: 'Content-Type must be application/json.' });
  try {
    const body = await readBody(req);
    return res.status(200).json(await runPipeline(body));
  } catch (error) {
    if (error instanceof InputError) return res.status(400).json({ error: error.message });
    return res.status(500).json({ error: 'The sandbox could not process the request.' });
  }
}
