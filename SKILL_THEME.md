# Unified Skill Architecture (v7.0)

## 1. Discovery, Design & Orchestration
- **ka-intake**: checks business requirement completeness before implementation; batches material questions once and enforces a safety floor on destructive/auth/billing requests.
- **ka-plan**: facilitates proportional technical reasoning (Explore / Quick / Design / Architecture) adapted to the repo's real stack; works standalone (Tier 1) or locks `.agents/memory/decisions.json` (Tier 2).
- **ka-workflow**: coordinates multi-step features and enforces Risk Tiers 1–4 across workers; runs in zero-setup chat mode (Tier 1) or mechanical `state-manager.js` mode (Tier 2).
- **ka-handoff**: packages concise repo state, verification status, and next actions into `docs/handoff/` between sessions.

## 2. Stack-Adaptive Implementation Workers (Follow-the-Repo)
- **ka-be**: polyglot backend engineer (matches existing MVC/modular/serverless layout, or applies Ports & Adapters when domain complexity warrants).
- **ka-fe**: universal frontend/UI engineer (adapts to the repo's router, query/state library, and UI kit; enforces Loading/Empty/Error UX, WCAG 2.2 AA a11y, and component tests).
- **ka-db-schema**: database schema & zero-downtime migration architect across SQL engines and ORMs; self-enforces confirmation before destructive or live DB changes.
- **ka-contract**: API contract designer & verifier (OpenAPI, Zod, Pydantic, GraphQL, gRPC/Protobuf) with breaking-change and drift checks.
- **ka-ops**: DevOps, CI/CD & SRE engineer (Docker, Compose, K8s/Helm, Terraform, CI pipelines, release/rollback, observability); self-enforces typed confirmation + rollback plan before mutating live environments.

## 3. Quality, Diagnostics & Git Safety
- **ka-test**: TDD coach & QA architect enforcing RED → GREEN verification at the fastest effective test layer.
- **ka-debug**: 5-phase systematic debugger (reproduce → minimize → hypothesis → root-cause fix + regression test + optional SEV1/2 postmortem).
- **ka-review**: pragmatic, architecture-aware diff reviewer focusing on real bugs, authz/IDOR/security, SQL/N+1 performance, and dead code.
- **ka-verify**: generates and maintains a project-local verification skill plus feature map, so "it works" means a driven real surface with surviving evidence, not a proxy.
- **git-guardian**: git safety layer protecting uncommitted work and preventing destructive history/branch accidents across both PR-based and trunk-based repos.
- **ka-pr**: PR lifecycle operator (open/clean PR, red CI triage, conflict resolution with build/test proof, review-comment handling); defers every destructive git rule to git-guardian.
