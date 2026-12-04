# Decisions

- **Replay durability.** Inbox mutations and WebSocket events currently use separate MongoDB writes. A process kill between the writes can leave a change missing from replay. Each workspace's replay history also shares one MongoDB document. The open decision is how to make publication recoverable and bound storage while preserving ordered replay across replicas.
- **Outbound throughput.** The sender serializes provider requests per workspace and uses a shared cooldown. The open decision is whether that throughput is sufficient under slow provider responses and the 60-second failover target. Use level results to decide.
- **Windows harness.** The harness starts processes through sh and kills Unix process groups. Run it from PowerShell first, then use Git Bash if shell lookup fails. Treat kill and failover results as unverified if the runtime cannot deliver the requested process-group signals.

## Verification

- Level 1 passed 24/24 through Git Bash. PowerShell could not resolve the harness's sh executable.
- Level 5 passed 15/15 through Git Bash with two replicas. Six live frames and four replayed frames arrived in order with no tenant leakage.
- Git Bash resolved sh, but Windows Node left a harness child running after the negative-PID kill. Use the unchanged harness in Linux Node on Docker Desktop for process-kill checks.
- Level 2 passed 14/14 on Node 22 in Docker Desktop. The original checker killed and restarted the server. All 171 inbound messages and 12 accepted replies survived.
- Level 3 passed 22/22 on Node 22 in Docker Desktop. Two replicas stored 173 inbound messages in order, delivered 24 burst replies once, and honored the shared Retry-After window. The surviving replica completed all 12 accepted replies within 60 seconds.
- The public profiles passed with the current sender and replay design. Level 4 requires the private grading fixture. A process kill between an inbox write and event publication remains an open replay case.
