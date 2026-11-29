# Index of FE Templates

Here are the standard reference implementations for React/Frontend integration tasks:

1. [Server Driven UI](./server-driven-ui.md): Authorization checks via API returned `_actions` and fallback to Read-Only Mode (Graceful Degradation).
2. [Query Factory](./query-factory.md): Modular query keys design for React Query caching, mapping endpoints with proper tenant (`orgId`) context.
3. [Optimistic Mutation](./optimistic-mutation.md): Instant 60fps UI updates with automatic rollback when the server rejects the mutation.
4. [Platform Native Adapter](./platform-native-adapter.md): Web/native (Tauri v2 / Electron) boundary with zero native leaks in shared code.
