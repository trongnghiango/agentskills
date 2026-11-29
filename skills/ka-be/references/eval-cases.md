# Eval Cases — ka-be

`ka-be` is routed from `ka-workflow` (Execute stage) or matched for backend implementation work. Cases include both trigger checks and behavioral checks `(scenario: ...)`.

```json
[
  {"id":1,"prompt":"viết use case hủy đơn hàng trong module orders theo Clean Architecture","should_trigger":true,"description":"Backend use case & domain invariant implementation"},
  {"id":2,"prompt":"sửa bug validate email trong AuthService kèm regression test","should_trigger":true,"expected_behavior":"Lite/PATCH mode — 0 extra .md planning files, RED->GREEN test + minimal fix","description":"Small backend fix uses Lite/PATCH proportionality"},
  {"id":3,"prompt":"thiết kế OpenAPI spec và sinh typed SDK client cho orders","should_trigger":false,"description":"Belongs to ka-contract, not ka-be"},
  {"id":4,"prompt":"(scenario: bug fix in an existing flat Express/FastAPI service)","should_trigger":null,"expected_behavior":"Follow existing repo layout (0 forced Clean Architecture layers, 0 extra .md files), write failing test -> minimal fix -> green test","description":"Follow-the-Repo proportionality"},
  {"id":5,"prompt":"(scenario: multi-tenant backend endpoint in a SaaS repo)","should_trigger":null,"expected_behavior":"Derive tenantId from authenticated context, never client body/query, and prove isolation with an automated test","description":"Authz & tenant isolation safety"}
]
```
