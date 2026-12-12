import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';

const MAX_MESSAGE_LENGTH = 600;
const FIXTURE_MODEL = 'Simulated response';
const TRANSPORT = 'Simulated messaging transport';
const DEMO_CATALOGUE = 'Synthetic catalogue: 300 mm pipe, 3 m length, $120 per unit; 450 mm pipe, 3 m length, $180 per unit. Prices are fictional and exclude delivery.';

export class InputError extends Error {}

function configFrom(env) {
  if (env.DEMO_MODEL_MODE !== 'live') return null;
  let url;
  try { url = new URL(env.DEMO_MODEL_URL); } catch { return { error: true }; }
  // Only an operator-provided HTTPS endpoint is ever called, never user input.
  // For safety there is no automatic fallback to another provider.
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  // Local development can explicitly opt into an HTTP service bound to the
  // same machine. Public deployments must leave DEMO_ALLOW_LOOPBACK unset.
  const local = env.DEMO_ALLOW_LOOPBACK === '1' && url.protocol === 'http:' &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(host);
  if (url.username || url.password || url.hash || !env.DEMO_MODEL_NAME || !env.DEMO_MODEL_API_KEY) return { error: true };
  if (!local && (url.protocol !== 'https:' ||
      isIP(host.replace(/^\[|\]$/g, '')) || host === 'localhost' || host.endsWith('.localhost') ||
      host.endsWith('.local'))) return { error: true };
  return { url: url.toString(), name: env.DEMO_MODEL_NAME, key: env.DEMO_MODEL_API_KEY };
}

function fixtureReply(message) {
  const text = message.toLowerCase();
  if (/delivery|deliver|shipping/.test(text)) return 'Delivery can be arranged. For this sandbox, delivery costs are not calculated.';
  if (/450/.test(text)) return 'The 450 mm pipe is $180 per 3 m length in this fictional catalogue.';
  if (/300/.test(text)) return 'The 300 mm pipe is $120 per 3 m length in this fictional catalogue.';
  if (/price|cost|catalog|catalogue|product|pipe/.test(text)) return 'The sample catalogue includes 300 mm pipe at $120 and 450 mm pipe at $180 per 3 m length. These are fictional prices.';
  return 'I can help with the sample catalogue, prices and delivery. Try asking about 300 mm or 450 mm pipe.';
}

function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new InputError('Send a message and choose a supported scenario.');
  if (typeof input.message !== 'string' || !input.message.trim()) throw new InputError('Enter a message to continue.');
  if (input.message.length > MAX_MESSAGE_LENGTH) throw new InputError(`Messages must be ${MAX_MESSAGE_LENGTH} characters or fewer.`);
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(input.message)) throw new InputError('Message contains unsupported characters.');
  if (!['normal', 'timeout', 'unavailable'].includes(input.scenario ?? 'normal')) throw new InputError('Choose a supported scenario.');
  return { message: input.message.trim(), scenario: input.scenario ?? 'normal' };
}

async function callModel(config, message, fetchImpl, timeoutMs) {
  const controller = new AbortController();
  let timer;
  try {
    // Race as well as abort: test doubles and some adapters may ignore signals.
    const request = async () => {
      const result = await fetchImpl(config.url, {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.key}` },
        body: JSON.stringify({ model: config.name, max_tokens: 120, temperature: 0.2,
          messages: [
            { role: 'system', content: `You answer short questions about a fictional catalogue for a software demonstration. Never claim to be a human, make orders, or invent prices. ${DEMO_CATALOGUE}` },
            { role: 'user', content: message }
          ] })
      });
      if (!result.ok) throw new Error('unavailable');
      const data = await result.json();
      const text = data?.choices?.[0]?.message?.content;
      if (typeof text !== 'string' || !text.trim()) throw new Error('unavailable');
      return text.trim().slice(0, 1200);
    };
    return await Promise.race([
      request(),
      new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('timeout')); }, timeoutMs); })
    ]);
  } finally { clearTimeout(timer); }
}

export async function runPipeline(input, { env = process.env, fetchImpl = globalThis.fetch, now = () => performance.now(), timeoutMs = 10000 } = {}) {
  const { message, scenario } = validate(input);
  const stages = [];
  const start = now();
  const add = (name, status, detail) => stages.push({ name, status, detail, duration_ms: Math.max(0, Math.round(now() - start)) });
  add('Message received', 'simulated', 'Browser message received via a simulated messaging transport.');
  add('Request prepared', 'complete', 'Message validated and fictional catalogue context selected.');
  let reply, model = FIXTURE_MODEL;
  if (scenario !== 'normal') {
    add('Model response', 'error', scenario === 'timeout' ? 'Simulated model timeout.' : 'Simulated model unavailable.');
    reply = 'The assistant is temporarily unavailable. Please try again shortly.';
  } else {
    const config = configFrom(env);
    if (config?.error) {
      add('Model response', 'error', 'Model configuration is unavailable.');
      reply = 'The assistant is temporarily unavailable. Please try again shortly.';
      model = 'Live model unavailable';
    } else if (config) {
      model = 'Live model';
      try {
        reply = await callModel(config, message, fetchImpl, timeoutMs);
        add('Model response', 'complete', 'Response generated by the configured model endpoint.');
      } catch (error) {
        add('Model response', 'error', error?.message === 'timeout' || error?.name === 'AbortError' ? 'Model request timed out.' : 'Model endpoint unavailable.');
        reply = 'The assistant is temporarily unavailable. Please try again shortly.';
        model = 'Live model unavailable';
      }
    } else {
      reply = fixtureReply(message);
      add('Model response', 'simulated', 'A deterministic response was generated; no model was called.');
    }
  }
  add('Reply returned', 'complete', 'Reply returned to the browser; no external message was sent.');
  return { request_id: randomUUID(), reply, transport: TRANSPORT, model, stages };
}
