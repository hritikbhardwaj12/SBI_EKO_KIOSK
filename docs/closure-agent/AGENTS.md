# AGENTS.md: Closure Contingency Agent

## Goal

**Business outcome:** when a CSP (Customer Service Point) closes, or its operator goes
silent during opening hours, customers with requests waiting there are not left stuck.
They get a clear reason, a few choices, and a fast route to being served.

**Measure this outcome with the success metric below.**

## User

- **Customers** with a pending request at the closed counter. They choose what happens next.
- **CSP operators** benefit indirectly: fewer angry calls, and no need to tell each waiting
  customer one by one.
- **Eko operations** benefit from a record of closures by cause and length, which helps with
  planning and with CSP follow-up.

## System

The worker sits inside the kiosk platform (`server/server.js`):

- Reads CSP status, status reason, holidays, last heartbeat, and the operator's opening hours.
- Reads active service requests and each customer's verified mobile number.
- Writes customer notices, the request's `contingency` record and audit trail, and the closure log.
- Runs every 60 seconds, plus once after each customer choice.
- Does **not** change a CSP's status, cash balance, or the operator's work.

The larger workflow is: **customer submits request → operator serves it → closure happens →
worker offers options → customer chooses → request continues at its new CSP or is cancelled.**

## Inputs

| Input | Source | Used for |
|---|---|---|
| CSP status (`OPEN`, `TEMPORARILY_UNAVAILABLE`, `CLOSED`) | operator availability form | deciding whether a closure exists |
| `statusReason` text | operator, free text | working out the cause category |
| `holidays` (YYYY-MM-DD) | operator | recognising planned closures |
| `lastSeenAt` | operator page heartbeat (every 60 s while open) | "not online" detection |
| Operating hours (09:00–19:00 IST, Mon–Sat) | CSP record | deciding if silence counts |
| Active requests (pending, in progress, waiting for cash) | service request records | who to notify |
| Request amount and type | request record | which nearby CSPs can serve it |
| Nearby CSPs with coordinates and status | CSP records | the options offered |
| Free cash per CSP | cash ledger (cash-hold logic) | withdrawal options only |
| Closure log (30 days) | worker's own memory (MEMORY.md) | recommended choice |
| Customer choice (MOVE / WAIT / CANCEL) | `POST /api/contingency/:id/choose` | final action |

## Decisions (what the worker can decide on its own)

1. **Explained or silent.** A closure with a status reason, or a holiday today, is explained.
   A closed CSP with no reason is silent. An open CSP whose operator has been offline for
   60 minutes during opening hours is "not online".
2. **When to offer.** Explained closures: offered at once. Silent closures: after 60 minutes.
   "Not online": offered at once, since the 60 minutes have already passed.
3. **Which options.** Up to three open CSPs, nearest first. For withdrawals, only CSPs that
   have enough free cash.
4. **Which choice to recommend.** WAIT if this CSP's past closures (30 days) had a median of
   60 minutes or less; otherwise MOVE. With no history, MOVE.
5. **When a closure has ended.** When the CSP is working again, the closure is logged and
   waiting customers are told their request continues.
6. **Whom to notify**, and with what message.

## Outputs

- **Customer notices** (types in TOOLS.md): offer, assigned to a new CSP, waiting, cancelled, open again.
- **Request record:** `contingency` block (state, cause, reason, options, recommended choice,
  chosen choice, moved-to CSP) and an audit-trail entry for each action.
- **Closure log entry:** CSP, cause, start, end, length, and the customer's choice.

Sample outputs are in SAMPLES.md.

## Constraints: what the worker must not do

- Must not choose for the customer. Only the customer picks MOVE, WAIT or CANCEL.
- Must not offer a CSP that is not open, or that cannot pay a withdrawal.
- Must not change CSP status, cash, or request amounts. Its only change to a request is the
  `contingency` block, the audit trail, and the status `REJECTED` after a customer's CANCEL.
- Must not send a customer another customer's information.
- Must not send request details, mobile numbers, or account numbers outside the customer's own notice.
- Must not offer the same request twice in one closure.
- Must not treat silence outside opening hours as a fault.
- Must not use an AI model to make these decisions. The rules are fixed and tested.

## Definition of Done

The workflow is complete, useful and acceptable when all of these hold:

1. Every active request at a closed or silent counter gets exactly one offer (or a WAIT
   notice) within 2 minutes of the rule being met. **Target; the 60-second run meets this.**
2. Every offer lists only open CSPs that can serve the request, with full details.
3. The customer's choice is applied once, and a second choice is refused.
4. Every closure ends with a closure-log entry, and waiting customers are told when the CSP reopens.
5. Every action appears in the request's audit trail.
6. The worker's tests pass (16 tests).
7. **Met for the cases in the escalation table** (no nearby CSP, unknown cause, missing customer ID, undecided offer after 4 hours). Failed notice delivery and refused choices are not yet escalated.

**Completion checklist:** see README.md.

## Escalation: when the worker must stop and ask a human

The worker raises the cases marked **Built** below as helpdesk alerts (`GET /api/helpdesk/alerts`; an operator marks each one handled with `POST /api/helpdesk/alerts/:id/handled`). No screen shows them yet. Rows marked **Target** are not built.

| Situation | Target action |
|---|---|
| No open CSP nearby that can serve the request | **Built:** tells the customer no counter is nearby, recommends WAIT, raises a `NO_OPTIONS` alert |
| Request still open 4 hours after the offer, with no choice | **Built:** raises an `UNDECIDED_4H` alert; never cancels on the customer's behalf |
| No reason given, or a reason that matches no known category | **Built:** says the operator has not given a reason, raises an `UNKNOWN_CAUSE` alert |
| A customer's choice is refused twice | **Target** |
| Notice delivery fails | **Target:** retry on the next tick; alert after 3 failures. Not built: failures are not detected yet. |
| Any request for a refund, complaint, or exception | Always a human. The worker does not handle these. |

Thresholds (60 minutes, 4 hours, and 3 failures for notices) are proposals for Eko to confirm. A request with no customer ID raises a `NO_CUSTOMER_ID` alert and is never sent to anyone else.

## Audit and logging

- Every decision is written into the request's audit trail with a time and actor
  (`AI_AGENT_CLOSURE` for the worker, `CUSTOMER` for the customer). See WORKFLOW.md.
- The closure log records each closure and its outcome (MEMORY.md).
- The closure log holds no mobile numbers or names: only CSP ID, cause, times, length, the
  customer's choice, and the request ID. Customer identity stays in the encrypted database.

## Success metric

| Metric | Definition | Baseline | Target (proposal) |
|---|---|---|---|
| Time to first notice | Minutes from the rule being met to the customer's notice | Not measured | Under 2 minutes |
| Stuck requests | Requests still waiting at a closed counter after 4 hours with no choice | Not measured | Zero without a human alert |
| Choice rate | Share of offers that get a customer choice within 4 hours | Not measured | Over 60% (proposal) |
| Moved and served | Share of MOVE choices where the request is completed at the new CSP | Not measured | Track first |
| Learning accuracy | Share of WAIT recommendations where the CSP reopened within 60 minutes | Not measured | Track first |

Only the first metric can be computed from the current data. The others need a
completed-request flag and a reopen timestamp that are not yet recorded.

## Next version

1. A helpdesk screen that lists alerts, with a reply path to the customer.
2. Retry and alert for failed notices and refused choices (README.md, defect 3).
3. Record the reopen time and the completion of moved requests, so the success metrics can be measured.
4. Let the helpdesk set the 60-minute threshold per CSP instead of one value for all.
5. Add notices by SMS when the customer has no app session.
