// Local-only synthetic message exercise. This is not an HTTP server or a Twilio receiver.
import { pathToFileURL } from 'node:url';
import { runPipeline } from '../lib/pipeline.js';

const FROM = 'whatsapp:+15550100001';
const TO = 'whatsapp:+15550100002';
const MAX_ENTRIES = 100;
const TTL_MS = 60_000;

export function createSimulator({ now = Date.now, respond = message => runPipeline(
  { message }, { env: {}, fetchImpl: () => { throw new Error('Network calls are disabled'); } }
) } = {}) {
  // This map only belongs to this local process; it is not durable or shared.
  const messages = new Map();
  return async function simulate(form) {
    if (!(form instanceof URLSearchParams)) throw new TypeError('Expected synthetic form data');
    for (const field of ['MessageSid', 'From', 'To', 'Body']) {
      if (form.getAll(field).length !== 1) throw new Error(`Expected exactly one ${field}`);
    }
    const sid = form.get('MessageSid');
    const body = form.get('Body');
    if (!/^SIM-[A-Za-z0-9_-]{1,48}$/.test(sid) || form.get('From') !== FROM || form.get('To') !== TO) {
      throw new Error('Only synthetic IDs and the fixed sample addresses are accepted');
    }
    if (!body.trim() || body.length > 600 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(body)) {
      throw new Error('Invalid synthetic message body');
    }
    // Keep in-flight entries until they finish, so simultaneous retries share a result.
    for (const [key, entry] of messages) {
      if (entry.finishedAt !== null && now() - entry.finishedAt >= TTL_MS) messages.delete(key);
    }
    const existing = messages.get(sid);
    if (existing) {
      if (existing.body !== body) throw new Error('Synthetic ID already used for a different message');
      return { ...await existing.result, duplicate: true };
    }
    if (messages.size >= MAX_ENTRIES) throw new Error('Local simulator capacity reached');
    const entry = { body, finishedAt: null };
    entry.result = Promise.resolve().then(() => respond(body)).then(result => ({
      messageSid: sid,
      reply: result.reply,
      responseSource: result.model,
      transport: 'Synthetic local event; no message sent',
      authentication: 'Not implemented; no public receiver',
      duplicate: false
    })).then(result => { entry.finishedAt = now(); return result; }, error => {
      messages.delete(sid);
      throw error;
    });
    messages.set(sid, entry);
    return entry.result;
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const simulate = createSimulator();
  const event = new URLSearchParams({ MessageSid: 'SIM-example-1', From: FROM, To: TO,
    Body: 'What is the price of the 300 mm pipe?' });
  const first = await simulate(event);
  const retry = await simulate(event);
  console.log(JSON.stringify({ first, retry, note: 'Duplicate memory is local to this process and expires after one minute.' }, null, 2));
}
