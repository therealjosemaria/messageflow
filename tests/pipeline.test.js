import test from 'node:test';
import assert from 'node:assert/strict';
import { runPipeline, InputError } from '../lib/pipeline.js';
import handler from '../api/message.js';

const sample = { message: 'What is the price of a notebook?', scenario: 'normal' };

test('simulated request returns a fictional answer and honest provenance without a network call', async () => {
  const result = await runPipeline(sample, { env: {}, fetchImpl: () => { throw new Error('unexpected network'); } });
  assert.equal(result.reply, 'A notebook is $12.');
  assert.match(result.transport, /simulated/i);
  assert.match(result.model, /simulated/i);
  assert.equal(result.stages.find(s => s.name === 'Model response').status, 'simulated');
  assert.match(result.request_id, /^[a-f0-9-]{36}$/);
});

test('the fictional stationery catalogue answers a pen question and a general product question', async () => {
  const pen = await runPipeline({ message: 'How much are pens?' }, { env: {} });
  const catalogue = await runPipeline({ message: 'What products are available?' }, { env: {} });
  assert.equal(pen.reply, 'Pens are $4 each.');
  assert.match(catalogue.reply, /notebooks at \$12 and pens at \$4/);
});

for (const scenario of ['timeout', 'unavailable']) {
  test(`the ${scenario} scenario returns an explicit fallback without making a model request`, async () => {
    const result = await runPipeline({ ...sample, scenario }, { env: { DEMO_MODEL_MODE: 'live' }, fetchImpl: () => { throw new Error('unexpected network'); } });
    assert.match(result.reply, /temporarily unavailable/i);
    assert.match(result.stages.find(s => s.name === 'Model response').detail, /simulated/i);
  });
}

test('live mode uses the configured endpoint and truthful provenance', async () => {
  let call;
  const result = await runPipeline(sample, { env: { DEMO_MODEL_MODE: 'live', DEMO_MODEL_URL: 'https://model.example.test/v1/chat/completions', DEMO_MODEL_NAME: 'test-model', DEMO_MODEL_API_KEY: 'test-key' },
    fetchImpl: async (url, options) => { call = { url, options }; return { ok: true, json: async () => ({ choices: [{ message: { content: 'A model answer.' } }] }) }; } });
  assert.equal(result.reply, 'A model answer.');
  assert.equal(result.model, 'Live model');
  assert.match(call.url, /^https:/);
  assert.match(JSON.parse(call.options.body).messages[0].content, /fictional catalogue/i);
  assert.equal(JSON.stringify(result).includes('test-key'), false);
});

test('live timeout remains bounded even if transport ignores cancellation', async () => {
  const env = { DEMO_MODEL_MODE: 'live', DEMO_MODEL_URL: 'https://model.example.test/v1/chat/completions', DEMO_MODEL_NAME: 'test', DEMO_MODEL_API_KEY: 'private-test-key' };
  const result = await runPipeline(sample, { env, fetchImpl: () => new Promise(() => {}), timeoutMs: 10 });
  assert.equal(result.model, 'Live model unavailable');
  assert.match(result.stages.find(s => s.name === 'Model response').detail, /timed out/i);
  assert.doesNotMatch(JSON.stringify(result), /private-test-key/);
});

test('deadline also covers a stalled model response body', async () => {
  const env = { DEMO_MODEL_MODE: 'live', DEMO_MODEL_URL: 'https://model.example.test', DEMO_MODEL_NAME: 'test', DEMO_MODEL_API_KEY: 'key' };
  const result = await runPipeline(sample, { env, fetchImpl: async () => ({ ok: true, json: () => new Promise(() => {}) }), timeoutMs: 10 });
  assert.match(result.stages.find(s => s.name === 'Model response').detail, /timed out/i);
});

test('model URL cannot be selected by a visitor and configured literal private addresses are rejected', async () => {
  for (const url of ['https://127.0.0.1/v1', 'https://[::1]/v1', 'https://localhost/v1', 'https://x.local/v1']) {
    let called = false;
    const result = await runPipeline({ ...sample, url: 'https://attacker.example' }, { env: { DEMO_MODEL_MODE: 'live', DEMO_MODEL_URL: url, DEMO_MODEL_NAME: 'x', DEMO_MODEL_API_KEY: 'x' }, fetchImpl: () => { called = true; } });
    assert.equal(called, false);
    assert.equal(result.model, 'Live model unavailable');
  }
});

test('loopback model requires an explicit local opt-in', async () => {
  const env = { DEMO_MODEL_MODE: 'live', DEMO_MODEL_URL: 'http://127.0.0.1:39879/v1/chat/completions', DEMO_MODEL_NAME: 'local-test', DEMO_MODEL_API_KEY: 'unused', DEMO_ALLOW_LOOPBACK: '1' };
  const result = await runPipeline(sample, { env, fetchImpl: async url => {
    assert.equal(url, env.DEMO_MODEL_URL);
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'Local model answer.' } }] }) };
  }});
  assert.equal(result.model, 'Live model');
  assert.equal(result.reply, 'Local model answer.');
});

test('failed and invalid model configurations do not impersonate a simulated or live answer', async () => {
  for (const env of [
    { DEMO_MODEL_MODE: 'live', DEMO_MODEL_URL: 'http://localhost:3000', DEMO_MODEL_NAME: 'test', DEMO_MODEL_API_KEY: 'key' },
    { DEMO_MODEL_MODE: 'live', DEMO_MODEL_URL: 'https://model.example.test', DEMO_MODEL_NAME: 'test', DEMO_MODEL_API_KEY: 'key' }
  ]) {
    const result = await runPipeline(sample, { env, fetchImpl: async () => ({ ok: false }) });
    assert.equal(result.model, 'Live model unavailable');
    assert.match(result.reply, /temporarily unavailable/i);
  }
});

test('invalid inputs are rejected', async () => {
  for (const input of [{ message: '' }, { message: 'x'.repeat(601) }, { message: 'ok', scenario: 'bad' }, { message: 'hi\0' }, []]) {
    await assert.rejects(() => runPipeline(input, { env: {} }), InputError);
  }
});

function response() {
  return { headers: {}, setHeader(k,v) { this.headers[k] = v; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
}

test('HTTP handler rejects non-JSON, excessive bodies and non-POST methods', async () => {
  for (const [req, expected] of [
    [{ method: 'GET', headers: {} }, 405],
    [{ method: 'POST', headers: { 'content-type': 'text/plain' } }, 415],
    [{ method: 'POST', headers: { 'content-type': 'application/json', 'content-length': '9000' }, body: {} }, 400],
    [{ method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' }, 400],
  ]) {
    const res = response(); await handler(req, res); assert.equal(res.code, expected);
  }
});

test('HTTP handler executes the complete simulated message path', async () => {
  const res = response();
  await handler({ method: 'POST', headers: { 'content-type': 'application/json' }, body: sample }, res);
  assert.equal(res.code, 200);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.equal(res.body.stages.at(-1).name, 'Reply returned');
});
