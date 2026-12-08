# SAMPLES.md: inputs, outputs, failure scenario, demo script, test results

All customer, operator and request data below is **made up** for this document. CSP names
and addresses are the real kiosk names, and the phone numbers are placeholders.

## 1. Sample input

### CSP record (closed)

```json
{
  "id": "GGN-CSP-01",
  "name": "Eko SBI Grahak Seva Kendra – DLF Phase 3",
  "status": "CLOSED",
  "statusReason": "Power cut in the building",
  "holidays": [],
  "coordinates": { "lat": 28.4947, "lng": 77.0892 },
  "address": "DLF Phase 3",
  "operatorName": "Operator A",
  "operatorPhone": "+91 90000 00001",
  "lastSeenAt": "2026-12-08T05:25:00.000Z"
}
```

### Nearby open CSPs

```json
[
  { "id": "GGN-CSP-02", "name": "Eko SBI Banking Point – Sector 24", "status": "OPEN",
    "address": "Sector 24 Chowk", "operatorPhone": "+91 90000 00002",
    "operatingHours": "09:30 AM – 08:00 PM", "operatingDays": "Monday – Saturday",
    "coordinates": { "lat": 28.4960, "lng": 77.0900 } },
  { "id": "GGN-CSP-04", "name": "Eko SBI Jan Seva Kendra – Sikanderpur", "status": "OPEN",
    "address": "Sikanderpur Village", "operatorPhone": "+91 90000 00003",
    "coordinates": { "lat": 28.5300, "lng": 77.1300 } }
]
```

### Active request

```json
{
  "id": "REQ-SAMPLE-1",
  "targetCspId": "GGN-CSP-01",
  "customerName": "Sample Customer",
  "serviceType": "Cash Deposit",
  "status": "PENDING_OPERATOR_VERIFICATION",
  "details": { "total": 5000, "customerId": "9000000001" }
}
```

The worker reads the amount and the customer ID, but not the account number.

## 2. Scenario A: happy path

**Input:** the closed CSP above, the request, and two open CSPs. The closure was explained,
so the offer is immediate.

**Output (request record, abridged):**

```json
{
  "state": "OFFERED",
  "cause": "POWER",
  "recommended": "MOVE",
  "options": ["GGN-CSP-02", "GGN-CSP-04"]
}
```

**Customer notice (type `CSP_CLOSED_OPTIONS`):**

> Your request REQ-SAMPLE-1 at Eko SBI Grahak Seva Kendra – DLF Phase 3 is on hold. It is closed
> (Power cut in the building). Power problems are usually short. Please choose: 1) Move to Eko SBI
> Banking Point – Sector 24 (0.2 km away, Sector 24 Chowk, phone +91 90000 00002). 2) Move to Eko SBI
> Jan Seva Kendra – Sikanderpur (5.6 km away, Sikanderpur Village, phone +91 90000 00003). Or keep
> waiting at Eko SBI Grahak Seva Kendra – DLF Phase 3, or cancel the request. Recommended: move. No
> closure history here yet, so moving to a nearby CSP is the safest choice.

**Customer then chooses MOVE to GGN-CSP-02.** The request's `targetCspId` becomes
`GGN-CSP-02`, state becomes `MOVED`, and notice `CSP_ASSIGNED` gives the new CSP's full details.

**Customer request body:**

```http
POST /api/contingency/REQ-SAMPLE-1/choose
Authorization: Bearer <customer token>
Content-Type: application/json

{ "choice": "MOVE", "cspId": "GGN-CSP-02" }
```

Response `200`: `{ "message": "Your choice is saved.", "request": { … "targetCspId": "GGN-CSP-02" … } }`

## 3. Scenario B: intentional failure (fixed)

**The failure:** the counter is closed with **no reason**, and **no other CSP is open** nearby.

**Output before the fix (kept for the record):** the message said "Please choose:" with no
options, "Recommended: move", and "It is closed." with no reason. Nothing reached a person.

**Output after the fix:**

```
t+0 min:  changed=0, state=NONE (waiting out escalation time)
t+61 min: changed=3, state=OFFERED, cause=UNKNOWN, options=0
```

The three changes are the offer and two helpdesk alerts: `NO_OPTIONS` and `UNKNOWN_CAUSE`.

**Customer notice after the fix:**

> Your request REQ-SAMPLE-2 at Eko SBI Grahak Seva Kendra – DLF Phase 3 is on hold. It is closed.
> The operator has not given a reason for the closure. No other open counter is nearby right now,
> so moving is not possible. We suggest you keep waiting at Eko SBI Grahak Seva Kendra – DLF Phase 3,
> or cancel the request.

**Helpdesk alerts raised (operator API `GET /api/helpdesk/alerts`):**

```json
[
  { "type": "NO_OPTIONS", "requestId": "REQ-SAMPLE-2", "cspId": "GGN-CSP-01",
    "detail": "No open CSP nearby can take this request.", "handled": false },
  { "type": "UNKNOWN_CAUSE", "requestId": "REQ-SAMPLE-2", "cspId": "GGN-CSP-01",
    "detail": "The operator gave no reason, or one that matches no known category. Please categorise it.", "handled": false }
]
```

Defects 1, 2 and 3 in README.md are covered by this scenario.

**The worker's timing was correct before the fix:** the 60-minute rule for a closure with no
reason held (nothing at t+0, an offer at t+61). The failure was in the message and in the
missing escalation.

## 4. Scenario C: a moved request whose new CSP closes (fixed)

1. Request offered at GGN-CSP-01 (closed). Customer moves it to GGN-CSP-02.
2. GGN-CSP-02 closes later with "Staff leave".
3. Expected: a new offer.

**Before the fix:** `changes: 0`, state stayed `MOVED`, and no second offer was made.

**After the fix:**

```
1. offered at A: OFFERED [ 'B', 'C' ]
2. moved to: B state MOVED
3. B now closed -> changes: 1 state: OFFERED offers after move: 2
```

Defect 6 in README.md.

## 5. Demo script (short video, not yet recorded)

Target length: 3 to 4 minutes. Recording is still to do.

| Time | Scene | What to show |
|---|---|---|
| 0:00–0:20 | Problem | A customer at a counter that has closed. Their request is stuck. |
| 0:20–0:50 | Operator | The operator sets the counter to CLOSED with the reason "Power cut in the building". |
| 0:50–1:30 | Worker | Within a minute, the customer's phone shows the offer with three choices and a recommendation. |
| 1:30–2:15 | Customer | The customer taps MOVE. The request now shows the new CSP's address, phone and hours. |
| 2:15–2:45 | Operator | The operator's counter shows the closure and the request's audit trail. |
| 2:45–3:15 | Silent counter | The operator page is closed for an hour. The "not online" offer appears after the hour. |
| 3:15–3:45 | Honest limit | Show scenario B: no reason and no open CSP. The customer is told that moving is not possible, and a helpdesk alert is raised. |

## 6. Test results

- `server/contingency.test.js`: **25 tests, all passing.**
- The 16 original tests cover diagnosis, the 60-minute rule, options (nearest first, withdrawal
  cash), each customer choice, the recommendation from history, and the reopen notice.
- Nine tests were added for this spec. Eight failed before the fix and pass now. The ninth
  checks that a finished request cannot be changed, which already held. The eight cover:
  no nearby CSP (defect 1), no reason given (defect 2), the 4-hour undecided alert (escalation),
  one log entry per closure after a move (defect 4), no notice without a customer (defect 5),
  a moved request closing again (defect 6), and changing a WAIT choice (defect 7).
- One original test changed on purpose: "a choice can only be made once" asserted the old WAIT
  lock. It now asserts that a cancelled request cannot be changed.
- **Not covered by tests:** the helpdesk screen (not built), and retry for failed notices (not built).
