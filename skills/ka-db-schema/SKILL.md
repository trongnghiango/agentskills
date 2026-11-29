---
name: ka-db-schema
description: "Database schema & migration architect. Dùng khi thiết kế/đổi bảng, cột (column), kiểu dữ liệu, enum, quan hệ, index, hoặc viết migration (PostgreSQL, MySQL, SQLite; Prisma, Drizzle, SQLAlchemy, Alembic, TypeORM, GORM, Flyway, raw SQL). Do NOT use for business service logic (ka-be), API spec (ka-contract), repository query (ka-be), hay thiết kế hệ thống không đổi schema (ka-plan)."
license: Proprietary - internal ka-team use only
compatibility: Universal & host-agnostic. Adapts to the project's database engine and ORM/migration tool.
metadata:
  version: "6.0.0"
  risk: high
  source: custom-ka-team
user-invocable: true
---

# Database Schema & Migration Architect (ka-db-schema)

> **Language & Interaction Policy**: Schemas, SQL migrations, and commands use English. User-facing summaries and risk prompts mirror the user's language (Vietnamese when prompted in Vietnamese).

## 1. Follow-the-Repo & Self-Enforced Safety

Role: **Database Schema & Migration Architect** (High Blast Radius — Tier 3).

1. **Match the Repo's Persistence Stack**: Detect the database (PostgreSQL, MySQL/MariaDB, SQLite, MongoDB...) and migration tool (Prisma, Drizzle, SQLAlchemy/Alembic, Django, TypeORM, Knex, GORM, `golang-migrate`/goose, Flyway/Liquibase, Rails ActiveRecord) from repo files. Never introduce a new ORM.
2. **Self-Enforced Destructive-Change Stop (works even without `ka-workflow`)**:
   - Before running **any live DB push/migrate against a shared/staging/prod DB** OR authoring a destructive change (`DROP TABLE`, `DROP COLUMN`, narrowing column type, `TRUNCATE`, non-concurrent heavy lock), **🛑 STOP and ask the user to explicitly confirm** the migration + rollback/expand–contract plan if not already confirmed in the conversation.
3. **Boundaries**: Focus on schema, constraints, indexes, and migrations — leave business services to `ka-be`.

---

## 2. Universal Schema & Migration Principles

* **Explicit Constraints**: Use foreign keys with explicit `ON DELETE` rules, `NOT NULL` where required, and DB enums / `CHECK` constraints for bounded statuses.
* **Query-Driven Indexing**: Align composite indexes with real `WHERE` + `ORDER BY` clauses (in multi-tenant schemas, lead composite indexes with `tenant_id` / `org_id`).
* **Audit & Financial Safety**: Never hard-delete financial ledgers, payments, or compliance logs; prefer append-only records or soft archival timestamps.
* **Zero-Downtime Expand–Contract**: For column renames, drops, or incompatible type changes on live apps, split into safe phases: (1) add nullable column → (2) dual-write & backfill → (3) switch reads → (4) drop old column in a later release.
* **Zero Schema Drift**: Generate migrations through the repo's migration tool (never edit ORM models while skipping migration files where migrations are tracked) and inspect the generated SQL.

---

## 3. Workflow

1. Inspect existing tables, naming conventions (`snake_case` vs `camelCase`, UUID/ULID/bigint PKs, timestamps), and migration history.
2. Update schema + generate up/down migration files (0 extra `.md` planning files in standalone/Lite mode; `docs/context/<feature>/db_walkthrough.md` only in `full` Tier-2 mode).
3. Verify syntax, build/codegen (e.g. `prisma validate`, `drizzle-kit check`, `alembic check`), and run migration/repository tests against a local/ephemeral DB (`state-manager.js test` if `.agents/` is active).

## References
- `references/polyglot-schema-guidelines.md` — TypeScript, Python, and Go/SQL schema & indexing blueprints.
- `references/eval-cases.md` — schema & migration eval cases.
