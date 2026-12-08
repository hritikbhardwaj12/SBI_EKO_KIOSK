# MEMORY.md: what the worker remembers

The worker has no long-term memory of its own. Everything it knows is stored in the kiosk
database (`server/data.json`, encrypted with AES-256-GCM using `DATA_KEY`). It reads and
writes these parts only.

## Stores

| Store | Location | Holds | Written by | Read by |
|---|---|---|---|---|
| Episode per CSP | `db.cspEpisodes[cspId]` | start time, cause category, number of requests offered | Run, when a closure starts | Run, when the closure ends |
| Closure log | `db.closureLog[]` | CSP ID, cause, start, end, length, requests affected, counts of customer choices. No names, mobile numbers or request IDs. | Run, once per closure, when the counter reopens | Recommendation (30-day median) |
| Helpdesk alerts | `db.helpdeskAlerts[]` | type, request ID, CSP ID, fixed detail text, time, handled flag | `alertHuman` | Operator helpdesk API |
| Request contingency | `request.contingency` | state, cause, reason, offer time, options, recommended choice, chosen choice, move target | Run and `applyChoice` | Run (skip rule), customer app, operator page |
| Request audit trail | `request.auditTrail[]` | time, action, actor | Run and `applyChoice` | Operator page, audit |
| Notices | `db.notifications[]` | type, title, message, options, customer ID, request ID, time | `closureNotify` | Customer app (`GET /api/notifications`) |

## Retention

| Store | Current rule | Proposed rule |
|---|---|---|
| Episode | Removed when the CSP is working again | Same |
| Closure log | **Kept indefinitely.** Only the last 30 days are used, but nothing is deleted. The log holds no personal identifiers. | Keep for 2 years |
| Request contingency and audit | Kept with the request | Same as the request's own retention (not yet defined by Eko) |
| Notices | **Kept indefinitely** | Delete after 90 days |

## How the worker uses memory

- **Learning** (`recommendFor`): the median length of this CSP's closures in the last 30 days.
  60 minutes or less recommends WAIT; more recommends MOVE; no history recommends MOVE.
- **Not learning from anything else.** The worker does not learn from customer feedback,
  operator notes, or other CSPs. Those are possible future inputs.
- **Idempotency** comes from the request's own `contingency` state, not from a separate
  memory. This is why a request cannot be offered twice.

## What is deliberately not remembered

- The customer's name, mobile number, account number, or amount, in the closure log.
- The operator's login password or session token (kept only in memory on the server, and
  cleared on restart).
- Nothing beyond the category in the closure log. The operator's raw reason text is **not** in the closure log, but it *is* copied into each affected request's `contingency.reason` and into the customer's offer message. That is how customers see why a counter is closed.

## Known gaps

- Fixed: one closure gives one log entry (README defect 4).
- Closure log entries are never pruned.
- Fixed: a moved request is offered again when its new CSP closes (README defect 6).

## Related

- Privacy rules: PRIVACY_DPDP.md
- States that these stores support: WORKFLOW.md
