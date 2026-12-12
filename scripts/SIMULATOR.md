# Local synthetic messaging exercise

Run `node scripts/simulate-webhook.js` to process one fictional form-shaped
message and replay it once. The request uses synthetic identifiers and fixed
sample addresses; no network is contacted and no WhatsApp message is sent.
The response comes from the sandbox's scripted adapter.

The simulator is a local command, not an HTTP endpoint. It does not authenticate
Twilio signatures and must not be exposed as a webhook. Its bounded in-memory
duplicate check lasts one minute after completion within a single process. It
is not durable, shared across instances, or an implementation of Twilio delivery.
