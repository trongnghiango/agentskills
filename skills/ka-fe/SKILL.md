---
name: ka-fe
description: "Frontend & UI engineer. Dùng khi viết/sửa giao diện web/desktop/mobile, component, form, state, data fetching (React, Next.js, Vue, Svelte, Angular...). Tự nhận diện router/state/UI kit của repo, đảm bảo 3 trạng thái UX + a11y + component test. Do NOT use for backend (ka-be), DB (ka-db-schema), hay viết test thuần (ka-test)."
license: Proprietary - internal ka-team use only
compatibility: Universal & host-agnostic. Adapts to any modern frontend stack in standalone (Tier 1) or `.agents/` workflow (Tier 2) mode.
metadata:
  version: "7.0.0"
  risk: low
  source: custom-ka-team
user-invocable: true
---

# Universal Frontend Engineer (ka-fe)

> **Language & Interaction Policy**: Code, tests, and checks use English. User-facing summaries mirror the user's language (Vietnamese when prompted in Vietnamese).

## 1. Follow-the-Repo First (Zero Stack Lock-In)

Role: **Frontend & UI Engineer**. Build fast, accessible, well-tested interfaces using **the target project's actual framework and libraries**.

1. **Detect Stack from `package.json` & Existing Code**:
   - **Framework / Router**: Next.js (App/Pages Router), React + TanStack/React Router, Vue/Nuxt, SvelteKit, Angular, Remix, Tauri/Electron, React Native.
   - **Data & State**: TanStack Query, SWR, RTK Query, Server Components/Actions, Pinia, Zustand, Redux, Signals — **reuse what the repo already uses**; never install a second state/router library without asking.
   - **Styling / UI Kit**: Tailwind, CSS Modules, shadcn/ui, MUI, AntD, Radix, tokens — match existing design tokens and spacing.
2. **Zero Pre-Coding Ceremony**: Do not stop multiple times to ask permission for markdown plans before coding. Write **0 extra `.md` files** in standalone/Lite mode (`docs/context/<feature>/fe_walkthrough.md` only in `full` Tier-2 mode).

---

## 2. Universal Frontend Engineering Rules

* **Clean State Boundaries**: Keep server cache/async data separate from transient local UI state; avoid ad-hoc `fetch` inside raw mount effects without cancellation/error handling when the project has a query layer or framework loader.
* **3-State UX Completeness**: Every async or data-driven view handles **Loading** (skeleton/disabled submit), **Empty** (clear empty state), and **Error** (human-readable message + retry/recovery).
* **Authorization Hygiene**: Never rely on client-side role checks for security; reflect permissions from server responses/session capabilities (if the API provides capability flags, degrade gracefully to read-only when absent).
* **Responsive & Safe Navigation**: Use the framework's router `<Link>` for internal navigation; keep forms usable on mobile viewports and wrap wide tables/modals against overflow.
* **Native / Desktop Isolation**: In hybrid Web + Desktop/Mobile apps (Tauri, Electron, Capacitor), wrap native bridge calls behind an adapter with safe web fallbacks (`templates/platform-native-adapter.md`).

---

## 3. Testing & Accessibility

Read `references/accessibility.md` and `../ka-test/references/tdd-loop.md`:
1. **Component / Integration Tests**: Test user-visible behavior (loading, empty, success, error) using the repo's runner (Vitest/Jest + Testing Library, Vue Test Utils, Playwright CT). Mock at the network boundary (e.g. MSW) rather than mocking child components. Bug fixes start with a failing reproduction test.
2. **Accessibility (WCAG 2.2 AA)**: Interactive elements need accessible roles/labels (`<button>`, `<label>`, ARIA); support keyboard navigation and focus states.
3. **Visual Screenshots** *(optional, for critical E2E journeys or complex layouts when Playwright is configured)*: capture key states rather than slowing down trivial component edits.

---

## 4. Verification Before Done
Run the repo's real checks and report outcomes:
1. Typecheck / Lint (`tsc --noEmit`, `vue-tsc`, `svelte-check`, `eslint`) → **0 new errors**.
2. Component / unit tests (`RED → GREEN` via native runner, or `state-manager.js test` if `.agents/` is active).

## References & Optional Pattern Templates
- `references/accessibility.md` — WCAG 2.2 AA & accessible query checklist.
- `references/eval-cases.md` — frontend evals.
- Optional React/TS pattern templates: `templates/INDEX.md`, `templates/query-factory.md`, `templates/optimistic-mutation.md`, `templates/server-driven-ui.md`, `templates/platform-native-adapter.md`.
