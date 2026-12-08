# TOOLS.md: tools and contracts

The worker has six internal tools (JavaScript functions in `server/contingency.js`) and four
HTTP endpoints that it depends on or that customers and operators call. Nothing is called
over the network by the worker itself, and it uses no external AI service.

## Internal tools

### 1. `diagnose(db, csp, nowMs)`
- **Purpose:** decide whether a CSP is closed, silent, or working.
- **Inputs:** `csp` (status, statusReason, holidays, lastSeenAt); `nowMs`.
- **Returns:** `null` if the CSP is working. Otherwise `{ kind, explained, reason, category, usual, offlineMin }`.
  - `kind`: `CLOSED` or `NOT_ONLINE`.
  - `category`: `POWER`, `SYSTEM`, `EMERGENCY`, `CASH`, `STAFFING`, `PLANNED`, `OTHER`, `UNKNOWN`, or `NOT_ONLINE`.
- **Rules:** a closed CSP with a reason, or a holiday today, is explained. An open CSP silent
  for 60 minutes or more during opening hours (09:00–19:00 IST, Mon–Sat) is `NOT_ONLINE`.
- **Failure:** none thrown. A missing or unknown reason gives `OTHER` or `UNKNOWN`.

### 2. `nearbyOptions(db, csp, request, freeCashFor, km)`
- **Purpose:** choose up to three nearby options.
- **Inputs:** the closed CSP, the request (amount, type), `freeCashFor(csp)`, distance function `km(a, b)`.
- **Returns:** up to 3 objects `{ cspId, name, address, landmark, phone, operatorName, hours, days, distanceKm, cashAvailable }`, nearest first.
- **Rules:** only CSPs with status `OPEN` and coordinates. For a cash withdrawal, only CSPs whose free cash covers the amount.
- **Failure:** returns an empty list. This is the intentional-failure case (SAMPLES.md, scenario B).

### 3. `recommendFor(db, csp, nowMs)`
- **Purpose:** recommend WAIT or MOVE from this CSP's own history.
- **Returns:** `{ choice: 'WAIT' | 'MOVE', basis: <plain-language reason> }`.
- **Rules:** median of closures in the last 30 days. 60 minutes or less gives WAIT; more gives MOVE. No history gives MOVE.

### 4. `offerMessage(csp, request, diag, options, rec)`
- **Purpose:** write the customer's offer text.
- **Returns:** a string. Lists each option with distance, address and phone, then the
  recommendation and its basis.
- With an empty option list it says no counter is nearby and gives no move (README defect 1, fixed).

### 5. `runContingency(db, nowMs, freeCashFor, km, notify)`
- **Purpose:** the main run. Diagnoses every CSP, offers options to waiting requests,
  closes episodes when a CSP reopens, and logs closures.
- **Called by:** the server every 60 seconds, and nowhere else.
- **Returns:** number of changes made (used to decide whether to save).
- **Idempotent:** a request that already has an open `contingency` state (anything other than
  `NONE` or `RESOLVED`) is skipped, so a repeated run offers nothing twice.

### 6. `applyChoice(db, request, choice, cspId, freeCashFor, nowMs, notify, holdIfNoCash)`
- **Purpose:** apply the customer's MOVE, WAIT or CANCEL. After WAIT, the customer may still MOVE or CANCEL. A second WAIT is refused.
- **Inputs:** `choice` (`MOVE`, `WAIT`, `CANCEL`); `cspId` (required for MOVE; must be one of the offered options).
- **Returns:** `{ ok: true, request, moved?, held? }`, or `{ ok: false, status, error }`.
  - `409`: no open choice, or the chosen CSP is no longer open.
  - `400`: unknown choice, or a MOVE to a CSP that was not offered.
- **Effects:**
  - MOVE: sets `targetCspId`, `movedFrom`, state `MOVED`; sends `CSP_ASSIGNED` with full details. Counts the choice on the closure episode.
  - WAIT: state `WAITING`; sends `CSP_WAITING`.
  - CANCEL: state `CANCELLED`, request status `REJECTED`, `cancelledByCustomer: true`; sends `REQUEST_CANCELLED`. Counts the choice on the closure episode.

### 7. `alertHuman(db, nowMs, type, requestId, cspId, detail)`
- **Purpose:** raise a case to a person.
- **Effect:** adds an entry to `db.helpdeskAlerts` unless an entry with the same type and request ID already exists. Returns `true` only when a new alert was added.
- **Types:** `NO_OPTIONS`, `UNKNOWN_CAUSE`, `NO_CUSTOMER_ID`, `UNDECIDED_4H`.
- **Detail text** contains no personal data: the request ID, the CSP ID and a fixed sentence.

## HTTP endpoints

| Method and path | Who calls it | Auth | Purpose |
|---|---|---|---|
| `POST /api/contingency/:requestId/choose` | Customer app | Customer bearer token (verified mobile); the request must belong to that customer | Body `{ "choice": "MOVE"\|"WAIT"\|"CANCEL", "cspId": "<id, for MOVE>" }`. Returns `200` with the updated request, `400`, `404` (not your request), `409` (no open choice). |
| `POST /api/csp/:id/heartbeat` | Operator page, every 60 s while open | Operator login for that counter | Sets `lastSeenAt`. Missing heartbeat during opening hours is what triggers `NOT_ONLINE`. |
| `GET /api/notifications` | Customer app | Customer bearer token for personal notices | Lists notices. A notice with no `customerId` is shown to everyone (README defect 5). |
| `GET /api/helpdesk/alerts` | Helpdesk or operator | Any operator login | Lists alerts not yet handled. |
| `POST /api/helpdesk/alerts/:id/handled` | Helpdesk or operator | Any operator login | Marks one alert handled. |
| `PATCH /api/csp/:id/availability` | Operator page | Operator login for that counter | Sets status, reason and holidays. These are the inputs the worker reads. |

## Notification types the worker writes

| Type | When | Recipient |
|---|---|---|
| `CSP_CLOSED_OPTIONS` | Offer made | The request's customer |
| `CSP_ASSIGNED` | Customer chose MOVE | The customer, with the new CSP's full details |
| `CSP_WAITING` | Customer chose WAIT | The customer |
| `REQUEST_CANCELLED` | Customer chose CANCEL | The customer |
| `CSP_OPEN_AGAIN` | CSP reopened while the customer was waiting or offered | The customer |

## Contract rules

- Every tool is a pure function of its inputs, except `runContingency`, `applyChoice` and `alertHuman`, which change the database they are given.
- Inputs are validated where they enter the server (`cspId` must be an existing option; `choice` is upper-cased and checked).
- Tools never call the network, read files, or read environment variables.
