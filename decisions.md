# Decisions

- **Replay durability.** Inbox mutations and WebSocket events currently use separate MongoDB writes. A process kill between the writes can leave a change missing from replay. Each workspace's replay history also shares one MongoDB document. The open decision is how to make publication recoverable and bound storage while preserving ordered replay across replicas.
- **Outbound throughput.** The sender serializes provider requests per workspace and uses a shared cooldown. The open decision is whether that throughput is sufficient under slow provider responses and the 60-second failover target. Use level results to decide.
- **Windows harness.** The harness starts processes through sh and kills Unix process groups. Run it from PowerShell first, then use Git Bash if shell lookup fails. Treat kill and failover results as unverified if the runtime cannot deliver the requested process-group signals.

## Verification

- Level 1 passed 24/24 through Git Bash. PowerShell could not resolve the harness's sh executable.
