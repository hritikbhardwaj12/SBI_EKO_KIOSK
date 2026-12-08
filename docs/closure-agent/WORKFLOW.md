# WORKFLOW.md: states, transitions, retries, exceptions, audit

## Two sets of states

The worker tracks two things separately:

1. **CSP episode:** whether a counter is in a closure. Stored in `db.cspEpisodes[cspId]`.
2. **Request contingency:** what the worker has done for one customer's request. Stored in `request.contingency.state`.

### CSP episode

| State | Meaning | How it changes |
|---|---|---|
| Working | No closure. No episode entry. | Default |
| In episode | Closed, silent, or offline. Episode has a start time, cause category, and count of requests offered. | Starts on the first run that sees a problem |
| Ended | Counter working again. Episode logged and removed. | The next run that sees the counter working |

### Request contingency state

| State | Meaning |
|---|---|
| `NONE` | No contingency. Also the state when the field is absent. |
| `OFFERED` | Three choices sent. Waiting for the customer. |
| `WAITING` | Customer chose WAIT. Waiting for the counter to reopen. |
| `MOVED` | Customer chose MOVE. Request now belongs to the new CSP. |
| `CANCELLED` | Customer chose CANCEL. Request status set to `REJECTED`. |
| `RESOLVED` | The counter reopened while the customer was offered or waiting. |

## Transitions

```
            (CSP has a problem, request is active,
             and the wait rule is met)
NONE ───────────────────────────────────────────▶ OFFERED
                                                   │  │  │
                       customer chooses MOVE ◀─────┘  │  └─────▶ customer chooses CANCEL ──▶ CANCELLED
                              │                       │
                              ▼                       ▼
                            MOVED                 WAITING ◀── customer chooses WAIT
                              │                       │
   (counter reopens, while OFFERED or WAITING)        │
                                                      ▼
                                                  RESOLVED
                                                      │
                  (a later closure, while RESOLVED)   │
                 OFFERED ◀────────────────────────────┘
```

### Allowed transitions

| From | To | Trigger | Notice sent |
|---|---|---|---|
| NONE | OFFERED | Run finds the counter closed or silent, and the rule is met | `CSP_CLOSED_OPTIONS` |
| OFFERED | MOVED | Customer chooses MOVE to an offered, still-open CSP | `CSP_ASSIGNED` |
| OFFERED | WAITING | Customer chooses WAIT | `CSP_WAITING` |
| OFFERED | CANCELLED | Customer chooses CANCEL | `REQUEST_CANCELLED` |
| OFFERED or WAITING | RESOLVED | Counter reopens (run sees it working) | `CSP_OPEN_AGAIN` |
| RESOLVED | OFFERED | A later closure while the request is still active | `CSP_CLOSED_OPTIONS` |
| WAITING | MOVED | Customer chooses MOVE later | `CSP_ASSIGNED` |
| WAITING | CANCELLED | Customer chooses CANCEL later | `REQUEST_CANCELLED` |
| MOVED | OFFERED | The new CSP closes, and the rule is met | `CSP_CLOSED_OPTIONS` |

### Earlier gaps (defects 6 and 7, now fixed)

- MOVED → OFFERED: now allowed (defect 6). Previously a request moved to a second CSP got no offer when that CSP closed.
- WAITING → MOVED or CANCELLED: now allowed (defect 7). Previously a customer who chose WAIT could not change their mind.

### Rule that decides NONE → OFFERED

| Counter condition | Time before offer |
|---|---|
| Closed with a stated reason, or holiday today | Immediate |
| Closed with no reason | 60 minutes after the episode started |
| Open, but operator silent for 60+ minutes during opening hours | Immediate (the silence already counts as the 60 minutes) |
| Silent outside opening hours (09:00–19:00 IST, Mon–Sat) | Never. Not treated as a fault. |

## Retries and idempotency

The worker has **no retry logic of its own.** It relies on two properties:

1. **Scheduled retry.** The run repeats every 60 seconds. A request that could not be offered
   on one run is considered again on the next.
2. **Idempotent offers.** A request whose state is anything other than `NONE` or `RESOLVED`
   is skipped. A second run therefore cannot send a second offer for the same closure.
3. **Choice applied once.** `applyChoice` refuses any choice unless the state is `OFFERED`
   (a second tap returns `409`).

**Not handled:** a notice that fails to save. The database write and the notice write happen
in the same run, so a failed save loses both. The run after that sees the request still
`NONE` and offers again. This is the intended retry, but it means a customer could see
a repeated offer after a server crash. Noted for the next version.

## Exception handling

| Exception | Current behaviour | Target behaviour |
|---|---|---|
| No open CSP nearby | Says no counter is nearby, recommends WAIT, raises a `NO_OPTIONS` alert | Same, plus a helpdesk screen |
| Customer chose a CSP that closed since the offer | Refused with `409`, customer asked to choose again | Same (correct) |
| Customer picks a CSP not in the offer | Refused with `400` | Same (correct) |
| Background run throws | Logged to the console ("Background agent check failed"); no data change; next run tries again | Same, plus an alert after repeated failures |
| Database cannot be read (wrong `DATA_KEY`) | Run fails and is logged; nothing is written | Same. The server also refuses to start without the key. |
| Unknown cause text | Category `OTHER` or `UNKNOWN`; message says the operator has not given a reason; `UNKNOWN_CAUSE` alert | Same, and the operator picks a category |
| Customer never chooses | Stays `OFFERED`; `UNDECIDED_4H` alert after 4 hours | Same |

## Audit trail

Each step writes to `request.auditTrail` with a time and an actor:

| Action | Actor |
|---|---|
| Offer made ("Options sent to the customer") | `AI_AGENT_CLOSURE` |
| Moved to a new CSP | `CUSTOMER` |
| Customer chose to wait | `CUSTOMER` |
| Cancelled by the customer | `CUSTOMER` |

Notices are stored in `db.notifications` with `sender: 'AI Closure Agent'` and `generatedBy: 'AGENT_CLOSURE'`.
Closures are stored in `db.closureLog`. Neither is yet exported or reviewed by a person.

## Failure scenarios

The intentional failure is scenario B in SAMPLES.md: a closure with no reason, and no open CSP
nearby. It exposed defects 1 and 2 in README.md. Both are now fixed.
