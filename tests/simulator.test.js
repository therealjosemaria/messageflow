import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulator } from '../scripts/simulate-webhook.js';

function event(changes = {}) {
  return new URLSearchParams({ MessageSid: 'SIM-1', From: 'whatsapp:+15550100001',
    To: 'whatsapp:+15550100002', Body: 'How much is 300 mm pipe?', ...changes });
}

test('a synthetic event uses the existing scripted pipeline without external calls', async () => {
  const result = await createSimulator()(event());
  assert.match(result.reply, /\$120/);
  assert.match(result.responseSource, /simulated/i);
  assert.match(result.authentication, /not implemented/i);
  assert.equal(result.duplicate, false);
});

test('concurrent retries share work, but conflicting content is rejected', async () => {
  let calls = 0;
  const simulate = createSimulator({ respond: async () => {
    calls++; await new Promise(resolve => setTimeout(resolve, 10));
    return { reply: 'Synthetic answer', model: 'Simulated' };
  }});
  const [first, retry] = await Promise.all([simulate(event()), simulate(event())]);
  assert.equal(calls, 1);
  assert.equal(first.duplicate, false);
  assert.equal(retry.duplicate, true);
  assert.equal(first.reply, retry.reply);
  await assert.rejects(simulate(event({ Body: 'Different message' })), /different message/);
});

test('a retry is processed again when the local expiry has passed', async () => {
  let clock = 0, calls = 0;
  const simulate = createSimulator({ now: () => clock, respond: async () => {
    calls++; return { reply: 'ok', model: 'Simulated' };
  }});
  await simulate(event());
  clock = 60_000;
  assert.equal((await simulate(event())).duplicate, false);
  assert.equal(calls, 2);
});

test('only synthetic identifiers, fixed fictional addresses, and single fields are accepted', async () => {
  const simulate = createSimulator();
  for (const input of [event({ MessageSid: 'SM123' }), event({ From: 'whatsapp:+1234567890' }),
    event({ Body: '' }), event({ Body: 'x'.repeat(601) })]) {
    await assert.rejects(simulate(input));
  }
  const duplicateField = event(); duplicateField.append('Body', 'other');
  await assert.rejects(simulate(duplicateField));
});

test('failed work is not cached as a successful duplicate', async () => {
  let calls = 0;
  const simulate = createSimulator({ respond: async () => {
    if (++calls === 1) throw new Error('synthetic failure');
    return { reply: 'recovered', model: 'Simulated' };
  }});
  await assert.rejects(simulate(event()), /synthetic failure/);
  assert.equal((await simulate(event())).reply, 'recovered');
});
