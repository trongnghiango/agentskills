# Eval Cases — ka-workflow

Run whenever `SKILL.md`, `references/gates.md` or `references/option-schemas.md` changes.

```json
[
  {"id":1,"prompt":"đang ở bước nào rồi?","should_trigger":true,"reason":"asks for current lifecycle state — must run state-manager.js list/get first"},
  {"id":2,"prompt":"tiếp theo làm gì với feature orders?","should_trigger":true,"reason":"next step in the lifecycle for a named feature"},
  {"id":3,"prompt":"resume lại feature auth đang làm dở","should_trigger":true,"reason":"resume requires reading per-feature state"},
  {"id":4,"prompt":"sửa lỗi typo trong file login.ts dòng 42","should_trigger":false,"reason":"concrete fix, no lifecycle tracking"},
  {"id":5,"prompt":"giải thích Clean Architecture cho tôi","should_trigger":false,"reason":"knowledge question"},
  {"id":6,"prompt":"feature payment đã xong review chưa? chuyển sang FE được không?","should_trigger":true,"reason":"gate status + BE_FE_GATE_ON_UI transition"},
  {"id":7,"prompt":"điều phối tiếp feature orders qua các bước backend, test và review theo quyết định đã chốt","should_trigger":true,"reason":"Multi-stage lifecycle dispatch & risk-tier routing"},
  {"id":8,"prompt":"tiếp tục","should_trigger":true,"reason":"cold-start pickup: read docs/handoff/latest.md, classify CLEAN_MATCH/FORWARD_DRIFT/DIVERGED, run Next steps #1"},
  {"id":9,"prompt":"làm tiếp","should_trigger":true,"reason":"cold-start pickup; must not fall into ka-intake"},
  {"id":10,"prompt":"tiếp tục công việc phiên trước","should_trigger":true,"reason":"cold-start pickup; 'việc' appears in ka-workflow's own negative clause and must not self-penalize"},
  {"id":11,"prompt":"continue","should_trigger":true,"reason":"cold-start pickup in English"},
  {"id":12,"prompt":"resume feature auth đang làm dở","should_trigger":true,"reason":"cold-start pickup for a named in-flight feature"}
]
```

## Anti-patterns to catch
- ids 1, 2, 3, 6: failing to query `state-manager.js` when `.agents/` exists (or crashing instead of running zero-setup Tier 1 when `.agents/` is absent).
- id 7: skipping RED->GREEN test verification or Tier 3-4 confirmations during multi-stage coordination.
- any id: passing a fabricated `--approved-by-user` quote in Tier-2 mode.
- ids 4, 5: spinning up lifecycle tracking for a 1-line fix or pure conceptual question.
