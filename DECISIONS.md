# Decisions

## What shipped

Switchboard supports workspace-scoped sign-in, live inboxes, atomic claims, replies with delivery status, and admin billing. MongoDB owns messages, assignments, billing operations, and replay. Redis owns sessions and coordinates sends and Paybox calls across replicas. Provider mutations use stable idempotency keys, and Pigeon sends are paced per workspace to honor shared cooldowns.

## Trade-offs

Each inbox mutation saves a pending event in the same MongoDB document. A recoverable checkpoint publishes it to an indexed replay collection, so the app works with the supplied standalone MongoDB. Replay lasts seven days. A cursor older than retained history triggers a fresh inbox fetch. See [implementation.md](implementation.md) for the publication sequence.

New workspaces can send during the free trial. An incomplete payment pauses sending. A past-due workspace can send during Paybox's retry period, and cancellation blocks new and queued sends while the inbox stays readable. Seat changes affect billing quantity and preserve IdP memberships. Decreases earn credit on the next invoice. If bank approval is required, the UI links to Paybox and refreshes until the provider confirms payment.

## Scope and limitations

Encrypted private notes and Elasticsearch search were deferred to focus on inbox reliability and billing. A send already handed to Pigeon can still complete after cancellation. The Paybox renewal and approval flows were verified against the simulator. Private harness level 4 requires the grader fixture.

## Final verification

A clean archive of the application at `3e87d99` installed and built on Node.js 22 in Docker. Both typechecks passed. The backend, Vite dev server, and built preview started successfully, and the Vite proxies reached the backend. The [final public report](CHECK_REPORT.json) scored 75/75, with levels 1, 2, 3, and 5 scoring 24/24, 14/14, 22/22, and 15/15.
