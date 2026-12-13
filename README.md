# Messageflow

An interactive reconstruction of a WhatsApp assistant built for a civil
engineering business. The original integrated the business's Facebook and
WhatsApp Business accounts and used Twilio to route messages to a locally
hosted language model. The public demo uses fictional data and a separate
implementation.

## Original system

The original assistant used Qwen2.5 1.5B Instruct with llama.cpp. Its recovered
local runner specifies a Q4_K_M GGUF model. The messaging service includes
Twilio signature checks, input validation, in-memory session expiry, per-session
rate limiting, event-linked logs, and a retry and alert path for failed handoffs.
Customers could request sales follow-up; the notification included available
quote details for the team.
It also contains MessageSid deduplication logic; review of the recovered code
found that ordinary messages recorded without a response key can be treated as
cache misses, so reliable duplicate suppression is not established. Session and
rate-limit state are in memory, not durable or shared across instances.

These describe the original implementation, not features of the public
simulation. The recovered checkout does not contain the component connecting
the messaging service to the model.

## Design options

Depending on availability, latency and budget requirements, this architecture
could be extended with a second local or cloud deployment, a durable queue such
as Amazon SQS with idempotent consumers, and workload-specific load testing,
additional capacity or Redis caching. These are design options, not features
of the deployed client system or public demo.

## Explore

Enter a sample customer enquiry and follow its journey through transport,
validation, response and delivery.

The browser simulates the messaging channel: it does not send WhatsApp messages
or call Twilio. In the default configuration responses are scripted; the response
source is marked in the interface. No real
customer information or original client code is included. Please use fictional
messages. Requests are not intentionally persisted by the application; hosting
infrastructure may retain operational request metadata.

## Architecture

Browser → `POST /api/message` → request validation and fictional catalogue →
response adapter → reply and stage trace. The HTTP API is a Vercel Function.
The scripted demo displays illustrative stage times, not measured latencies;
the 750 ms model value is a hypothetical example, not a measurement of the Pi.
With a configured live model, displayed times are elapsed milliseconds from the
start of processing, not separate stage measurements.

The live adapter can call an operator-configured OpenAI-compatible chat-completions
endpoint using a secret, a request timeout and an output-token cap. It reports
failure explicitly; it never silently presents a scripted answer as a model answer.
The supplied configuration uses scripted responses. Live inference is **not
configured or validated on the public deployment**. Before exposing it publicly,
add shared rate/concurrency limits and, if applicable, provider spending limits, secure and test
the model gateway, and verify the actual endpoint and latency. URL configuration
is operator-controlled, not supplied by visitors; use only a trusted endpoint.

This reconstruction does not implement or authenticate actual Twilio webhooks,
durable message delivery, duplicate prevention, a conversation database or
client-facing transactions. Those are distinct engineering concerns, not claims
of the sandbox.

## Local inference check

On 12 December 2026, a separate, loopback-only llama.cpp server on a Raspberry Pi
loaded Qwen2.5-1.5B-Instruct Q4_K_M. The sandbox API sent it a fictional customer
question and returned its generated answer with `Live model` provenance in about
5.8 seconds. Both test processes were stopped afterwards. This is one local
end-to-end request, not a benchmark or a connected public model.

To reproduce on a machine with `llama-server` and a compatible local model file,
start the model server bound to `127.0.0.1:39879` (consult its own instructions).
Then in a separate terminal start this app:

```sh
DEMO_MODEL_MODE=live \
DEMO_MODEL_URL=http://127.0.0.1:39879/v1/chat/completions \
DEMO_MODEL_NAME=local-model \
DEMO_MODEL_API_KEY=local-unused \
DEMO_ALLOW_LOOPBACK=1 npm start
```

The example key is a placeholder for an unauthenticated loopback server, not a
credential. Stop the model when finished. Use synthetic data and a separate model
process; do not point the sandbox at a customer deployment.

## Run locally

Requires Node.js 20 or later. No package install is needed.

```sh
npm test
npm start
```

Open `http://127.0.0.1:3000`. The server binds only to loopback. Local defaults
are scripted and use no credentials or external model calls. To configure live
inference locally, consult `.env.example` and provide environment variables to
the process without committing credentials. Live mode requires an operator-
controlled HTTPS endpoint, or an explicitly enabled loopback URL for local
development (`DEMO_ALLOW_LOOPBACK=1`). Never enable loopback mode on a hosted
deployment. Live mode is not enabled by simply changing the UI.

For a local exercise of a synthetic form-shaped message and duplicate retry,
run `node scripts/simulate-webhook.js`. This is a command-line simulation, not
an authenticated Twilio webhook or durable delivery system. See
[`scripts/SIMULATOR.md`](scripts/SIMULATOR.md) for its limits.

## Tests and tradeoffs

`npm test` covers validation, scripted responses, failure simulation, configured
model requests with mocked transport, timeouts, error redaction and the HTTP
handler. Real external-model response quality, production-scale load, real Twilio
delivery and persistent idempotency have not been validated.

## Project provenance

This public code is a separate reconstruction and does not contain the original
client deployment.
No claim of vLLM, GPU infrastructure, commercial WhatsApp delivery by this
sandbox or live model inference in the default configuration is made.
