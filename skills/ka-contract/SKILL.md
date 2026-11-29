---
name: ka-contract
description: "API contract designer & verifier. Dùng khi định nghĩa/đổi hợp đồng API (OpenAPI/Swagger, Zod, Pydantic, JSON Schema, GraphQL, gRPC/Protobuf), sinh typed client, hoặc kiểm tra breaking change giữa BE và FE/consumer. Do NOT use for viết business logic (ka-be) hay DB migration (ka-db-schema)."
license: Proprietary - internal ka-team use only
compatibility: Universal & host-agnostic. Supports REST/OpenAPI, Zod, Pydantic, GraphQL, gRPC/Protobuf, and client codegen tools.
metadata:
  version: "6.0.0"
  risk: medium
  source: custom-ka-team
user-invocable: true
---

# API Contract Designer & Verifier (ka-contract)

> **Language & Interaction Policy**: Specs, schemas, and commands use English. User-facing summaries mirror the user's language (Vietnamese when prompted in Vietnamese).

## 1. Follow-the-Repo First

Role: **API Contract Architect**. Keep API providers and consumers strictly aligned without guessing payload shapes.
* **Match Existing Conventions**: Inspect how the repo already defines contracts (OpenAPI YAML/JSON, FastAPI Pydantic models, Zod/TypeBox schemas, tRPC, GraphQL `.graphql`, Protobuf `.proto`, or codegen tools like `openapi-typescript`, Orval, `buf`, `graphql-codegen`) and follow its exact folder paths and response envelope.
* **Sequencing**: When underlying DB columns are changing too, finalize schema types (`ka-db-schema`) first.

---

## 2. Universal Contract Rules

* **Single Source of Truth**: Define request/response types in one canonical contract/spec and generate or import types across consumers — avoid hand-copying interfaces in two places (`references/polyglot-contract-design.md`).
* **Boundary Security**: Separate public API DTOs from internal DB entities. Never accept privileged context (`tenantId`, `userId`, `role`) from untrusted client payloads when it belongs in auth session/token context, and never expose internal secrets in responses.
* **Explicit Validation & Coercion**: Bound pagination limits (`limit`, `cursor`/`offset`), coerce query/path string parameters explicitly, and document error status codes (`400`, `401`, `403`, `404`, `409`, `422`).
* **Backward Compatibility**: Treat removing fields, renaming fields, tightening required inputs, or changing types/status codes as **breaking changes** requiring consumer coordination or API versioning (`references/contract-verification.md`).

---

## 3. Workflow

1. Update or author the contract/spec following the project's envelope and naming style (`camelCase` vs `snake_case`).
2. Run codegen (if configured in the repo) and typecheck/build both provider and consumer packages.
3. Run breaking-change / OpenAPI diff or contract tests (`references/contract-verification.md`) and report a concise summary in chat (0 extra `.md` files unless running `full` Tier-2 mode).

## References
- `references/polyglot-contract-design.md` — TypeScript, Python, and Go contract patterns.
- `references/contract-verification.md` — breaking-change checklist, spec drift check, and consumer/provider verification.
- `references/eval-cases.md` — contract eval cases.
