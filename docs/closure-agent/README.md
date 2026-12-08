# AI Closure Contingency Agent: specification

Written for: the Eko product and operations team, and engineers who will maintain this worker.

**Repository:** https://github.com/hritikbhardwaj12/SBI_EKO_KIOSK (branch `security-cleanup`)
**Code:** `server/contingency.js`, wired into `server/server.js` (60-second background run,
`POST /api/contingency/:requestId/choose`, and the operator-only helpdesk alert routes)
**Tests:** `server/contingency.test.js`, 25 tests, all passing (`node --test contingency.test.js` from `server/`).

## Files in this folder

| File | What it covers |
|---|---|
| [AGENTS.md](AGENTS.md) | Goal, users, system, inputs, decisions, outputs, constraints, Definition of Done, escalation, success metric |
| [SOUL.md](SOUL.md) | How the worker behaves and speaks to customers |
| [TOOLS.md](TOOLS.md) | Tool definitions, contracts, and the HTTP endpoints |
| [MEMORY.md](MEMORY.md) | What is remembered, where, and for how long |
| [WORKFLOW.md](WORKFLOW.md) | States, transitions, retries, exception handling, audit |
| [PRIVACY_DPDP.md](PRIVACY_DPDP.md) | Data classes, what stays local, what may flow to Eko, DPDP approach |
| [SAMPLES.md](SAMPLES.md) | Sample inputs and outputs, the intentional failure, demo script, test results |

## What the worker is

This worker is **rule-based**. It does not call an AI model. It uses fixed rules, a
reason-category list read from the operator's own words, and each CSP's closure history.
It runs every 60 seconds on the server and acts only on requests that are waiting at a
closed or silent counter.

## Completion checklist

Status key: **Done** = built and tested. **Partial** = built, with a known gap. **Open** = not built.

| Item | Status | Notes |
|---|---|---|
| Working prototype in the repository | Done | Runs inside the kiosk server. Deployed copy on Render still runs an older branch until redeployed. |
| Sample inputs and outputs | Done | SAMPLES.md (made-up data, no personal data) |
| Workflow states and transitions | Done | WORKFLOW.md |
| Tool definitions and contracts | Done | TOOLS.md |
| Memory / state strategy | Done | MEMORY.md. Retention deletion is not built yet. |
| Privacy / DPDP approach | Partial | Design written; legal review and open items still needed (PRIVACY_DPDP.md) |
| Exception handling and retry | Partial | Idempotent retry on the next tick. Failed notice delivery is not retried (none is detected). |
| Human approval and escalation | Partial | Helpdesk alerts for four cases (AGENTS.md). Not yet shown on a helpdesk screen. |
| Audit and logging | Done | Request audit trail, closure log, and helpdesk alerts |
| One intentional failure scenario | Done | SAMPLES.md, scenario B. It exposed defects 1 and 2, both now fixed. |
| Demo video (short) | Open | Not recorded. A storyboard is in SAMPLES.md. |
| Test suite | Done | 25 passing tests, including one per defect below |

## Defects found while writing the spec

All seven were found by running the worker on made-up data, or by reading the code. Each one now
has a test. Eight of the nine new tests failed before the fix and pass now; the ninth checks a
rule that already held.

| # | Defect | Status now |
|---|---|---|
| 1 | With no open CSP nearby, the offer said "Please choose:" with an empty list and recommended moving | **Fixed.** Says no counter is nearby, recommends waiting, raises a `NO_OPTIONS` alert. |
| 2 | A closure with no reason said only "It is closed." | **Fixed.** Says the operator has not given a reason, and raises an `UNKNOWN_CAUSE` alert. |
| 3 | No human escalation | **Partly fixed.** Alerts for no options, unknown cause, a missing customer ID, and an offer undecided for 4 hours. Not yet: failed notice delivery and refused choices. |
| 4 | The closure log counted one closure twice (a customer move wrote a partial entry, and the reopen wrote another) | **Fixed.** A move no longer writes to the log. One entry per closure, written when the counter reopens, with the customer choices counted. |
| 5 | A notice with no customer ID was shown to every customer | **Fixed.** No notice is written. A `NO_CUSTOMER_ID` alert is raised instead. |
| 6 | A request moved to a CSP that later closed got no offer | **Fixed.** A moved request is offered again when its new CSP closes. |
| 7 | A customer who chose WAIT could not change their mind | **Fixed.** After WAIT the customer may still MOVE or CANCEL. A second WAIT is refused. |

**Note on the tests:** one existing test, "a choice can only be made once", asserted the old
WAIT lock. It was replaced with "a cancelled request cannot be changed afterwards", because
defect 7 is now the intended behaviour.

## Still open

- Helpdesk screen to read and handle alerts (the API exists; no screen yet).
- Retry and alert for failed notice delivery.
- Retention deletion job for closure-log request IDs and old notices (PRIVACY_DPDP.md).
- Erasure of a customer's data on request (PRIVACY_DPDP.md).
- Per-operator accounts instead of one login per counter.
- Recording the demo video.

## Autonomy split

**The worker decides on its own:** whether a closure is explained or silent; when to offer
options; which nearby CSPs to list (nearest three that are open, and can pay a withdrawal);
which choice to recommend; when a closure has ended; which customers to notify; and when to
raise a case to the helpdesk.

**Humans decide:** the operator sets the counter's status and reason; the team sets the
policy values (escalation time, opening hours, number of options, the 4-hour limit); the
customer makes the final choice; and staff handle every case in the helpdesk alert list.

## Next version

See the "Next version" section at the end of AGENTS.md.
