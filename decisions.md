# Decisions

- **Replay durability.** MongoDB persists each pending replay event with its inbox mutation. A recoverable checkpoint publishes it to the indexed replay collection. Replay is retained for seven days, after which the client fetches current inbox data and resumes from a new cursor. See [implementation.md](implementation.md).
- **Outbound throughput.** The sender serializes provider requests per workspace and uses a shared cooldown. The open decision is whether that throughput is sufficient under slow provider responses and the 60-second failover target. Use level results to decide.
- **Windows harness.** The harness starts processes through sh and kills Unix process groups. Run it from PowerShell first, then use Git Bash if shell lookup fails. Treat kill and failover results as unverified if the runtime cannot deliver the requested process-group signals.

## Verification

- Level 1 passed 24/24 through Git Bash. PowerShell could not resolve the harness's sh executable.
- Level 5 passed 15/15 through Git Bash with two replicas. Six live frames and four replayed frames arrived in order with no tenant leakage.
- Git Bash resolved sh, but Windows Node left a harness child running after the negative-PID kill. Use the unchanged harness in Linux Node on Docker Desktop for process-kill checks.
- Level 2 passed 14/14 on Node 22 in Docker Desktop. The original checker killed and restarted the server. All 171 inbound messages and 12 accepted replies survived.
- Level 3 passed 22/22 on Node 22 in Docker Desktop. Two replicas stored 173 inbound messages in order, delivered 24 burst replies once, and honored the shared Retry-After window. The surviving replica completed all 12 accepted replies within 60 seconds.
- The Phase 2 public profiles passed. Level 4 requires the private grading fixture.
- Phase 5 passed all public checks again after the replay change (75/75). The focused test recovered one event after each of five worker-kill points and verified resync from expired history.

## Billing decisions

- New workspaces can send during the free trial. An incomplete payment pauses sends until it succeeds. A past-due workspace can send during Paybox's retry period. Cancellation blocks new and queued sends, while inbox reads stay available.
- Seats affect billing quantity. Reducing seats keeps existing workspace members and their IdP roles. The UI tells the admin the unused amount becomes credit on the next invoice.
- When the bank requires approval, the admin sees an incomplete payment and a link to Paybox. The workspace becomes active after provider reconciliation confirms payment.
- Paybox POSTs use stable idempotency keys. MongoDB stores the pending operation and its result across restarts. Signed webhooks trigger an authoritative read, and periodic reconciliation recovers changes missed during downtime.
- Phase 6 passed the Paybox simulator smoke checks for concurrent subscriptions, seat proration and credits, declined payments, bank approval, failed renewals, cancellation, and forged webhooks. The full public harness remained at 75/75.
