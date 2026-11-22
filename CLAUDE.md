# CLAUDE.md

Read [AGENTS.md](AGENTS.md) first: layout, commands and the standing rules (observability first, API docs follow the
interface, no network in tests, no secrets, LF line endings).

- Features are tracked as work orders in `ralph/work-orders/` (template: `TEMPLATE.md`). New feature requests become a
  new `draft` work order there; only a human sets `approved`, `done` or `rejected`.
- Ask design questions (with a recommended default) before writing work orders or starting the Ralph loop.
- After changing a work order, regenerate the dashboard: `.\scripts\wo-dashboard.ps1`.
