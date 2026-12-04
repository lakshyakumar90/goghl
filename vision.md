# Switchboard vision

Switchboard gives support agents one workspace-scoped inbox for incoming messages, assignments, replies, and delivery status. Agents can work in separate browser tabs or connect to different server replicas and still see the same inbox.

## Live inbox and recovery

- Keep accepted inbox changes in MongoDB and deliver their notifications in increasing sequence order within each workspace.
- Let disconnected clients resume from their last sequence during a seven-day replay window. When that history expires, load the current inbox and continue from the new cursor.
- Use Redis for shared sessions and provider send coordination. Use MongoDB for durable message state and pending work so another replica can recover after a process kill.
- Keep Pigeon retries safe with stable provider idempotency keys and a workspace-wide cooldown.

Phase 6 adds billing with the same emphasis on durable state and safe retries.
