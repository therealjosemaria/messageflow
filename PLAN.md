# Messaging and model workflow: delivery plan

## Goal

An employer can explore a working, synthetic messaging workflow inspired by a
real client system built and operated by José. The public site is self-contained,
professional on mobile and desktop, and its source and operating tradeoffs are
reviewable. The historical client implementation remains separate and private.

## Evidence and representation

- José confirms that he built the real WhatsApp/Twilio application and that its
  deployed message pipeline called a locally hosted model. The recovered checkout
  contains the messaging application and a separate local-model runner; its
  available files do not recover the connection between them.
- The website and repository are a **new reconstruction** with synthetic business
  content. They must not imply that the displayed interface, operational controls,
  simulations or code are the original client deployment.
- Browser messages simulate a WhatsApp transport. Never claim an actual Twilio
  webhook was invoked or an actual WhatsApp message was sent in that flow.
- Model replies must identify the actual execution mode. A deterministic scripted
  result cannot be labelled as a live model. A real inference mode is a separate
  integration requiring an independently secured endpoint and limits.
- No actual client data, contact information, secrets, logs or private URLs enter
  the public repository, page, fixtures, tests or diagnostics.

## Proposed architecture

Browser chat and synthetic scenarios → isolated HTTP API → validated request →
message workflow → configured response adapter → response and per-stage trace.
An explicit offline adapter makes the experience reproducible; the model adapter
must clearly report availability, execution mode and failure. No production client
Twilio credentials or external messages are needed for reviewers.

Vercel Functions and static assets in a new dedicated project serve the sandbox.
No existing PT Plus project or client deployment is modified. A `vercel.app`
address is sufficient for the application; consider `messageflow` or a comparable
available project slug. A purchased domain is optional.

## Build and verification

1. Build the complete browser → API → response path with synthetic inputs and
   clear loading, validation and error behaviour. Provide a reproducible model
   timeout and unavailable case.
2. Verify request validation, timeout behaviour, trace/response consistency,
   inaccessible provider configuration, and that no live service is contacted.
   Run actual HTTP and responsive browser checks when available.
3. Keep the public default safe and bounded. A simulated browser request is not
   an authenticated Twilio event. Only implement real webhook signature checking
   and durable atomic MessageSid deduplication when those endpoints and storage
   are actually included; do not present simulated deduplication as real delivery.
4. If a live inference endpoint can be isolated, authenticated, rate-limited,
   time- and output-bounded and tested without interfering with the client,
   enable it as an explicitly identified mode. Otherwise report the remaining
   integration honestly rather than pretending generated replies are model output.
5. Review every tracked file for confidentiality and provenance, make a separate
   GitHub repository with concise setup/architecture/testing instructions, then
   deploy a separate Vercel project, test the actual public request/response flow
   and share the verified URL. The job application itself is not submitted.

## Scope boundaries

Do not start or stop the existing customer service. Do not send real WhatsApp
messages, provision paid services or register a paid domain. Do not expose a raw
model server, store private conversations or promise exactly-once message delivery.
The first release may demonstrate the synthetic workflow without implementing a
production Twilio webhook. A live model requires shared durable abuse controls;
serverless in-memory counters are not a substitute.
