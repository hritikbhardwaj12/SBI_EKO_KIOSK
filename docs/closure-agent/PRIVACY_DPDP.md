# PRIVACY_DPDP.md: privacy design

**This is a design note for Eko's team, not legal advice.** The approach below follows the
principles of India's Digital Personal Data Protection Act, 2023 (DPDP). Eko's data protection
officer and legal team must review it before any real customer data goes into production.

## 1. Data the worker touches

| Data | Category | Where it appears |
|---|---|---|
| Customer's verified mobile number | Personal (identifier) | Request `details.customerId`; notice `customerId` |
| Customer's name | Personal | Request `customerName` |
| Account number, amount | Personal, financial | Request `details`. The worker reads the amount only, not the account number. |
| Request ID | Pseudonymous identifier | Request, notices, helpdesk alerts |
| CSP name, address, landmark, hours, phone | Business information | Offers, notices, CSP records |
| Operator name and phone | Personal (staff) | CSP records, offers |
| Closure cause, times, length, choice | Operational (non-personal on its own) | Closure log |

## 2. What stays local

- **Everything.** The worker runs inside the kiosk server. It makes no network calls and
  uses no external AI service. All data stays in the encrypted database (`data.json`).
- The encryption key (`DATA_KEY`) and operator passwords (`OPERATOR_PASSWORDS`) stay in the
  host's environment (`server/.env` locally). They are never in the repository and never in
  a notice or a log.

**Hosting note:** when the service is hosted (currently Render), the host stores the data
file on its disk and runs the server. The host is a **data processor**. Eko needs a written
agreement with the hosting provider before real customer data is stored there. Local hosting
avoids this step.

## 3. What is never shared

Never shared outside the customer's own notices or the operator's own counter screen:

- Mobile numbers, account numbers, names of other customers.
- Request amounts linked to a person.
- `DATA_KEY`, `OPERATOR_PASSWORDS`, session tokens, OTPs.
- Customer names or numbers in helpdesk alerts. Alerts hold only a request ID and a fixed sentence.

## 4. What may flow to Eko (aggregated, non-personal)

For planning and CSP follow-up, Eko may receive **monthly aggregates only**:

- Number of closures per CSP, by cause category.
- Median and 90th-percentile closure length per CSP.
- Share of customers who chose MOVE, WAIT or CANCEL.
- Number of requests affected per closure, as a count.

Rules for the aggregate:

- No request IDs, mobile numbers, names, or account numbers.
- Groups of fewer than 5 requests are suppressed or merged, so a single customer cannot be
  identified from a small group.
- The aggregate is produced by a report that reads the closure log. The log holds no request IDs, so the report can use it directly. It
  is not a copy of the log. The report is not built yet.

## 5. Consent and notice

- Customers verify a mobile number with an OTP before the worker sends them anything personal.
  That verification is the basis for linking requests to a customer.
- **Gap:** the customer's app does not yet show a plain notice about what the agent does with
  their request (that it may offer nearby CSPs and send their request to one of them). This needs a
  notice in the customer app before the first real use.
- Customers are told the reason for a closure and the options they have. They are not asked
  to accept anything beyond their own choice.

## 6. Purpose limitation and minimisation

- The worker uses a customer's data only to handle that customer's request during a closure.
- The worker reads the request amount only to check that a nearby CSP can pay a withdrawal.
- It does not read or store account numbers in the closure log.

## 7. Storage limitation (retention)

| Store | Current | Proposed |
|---|---|---|
| Closure log (no names, IDs or numbers) | Kept indefinitely | Keep for 2 years |
| Helpdesk alerts (request ID and fixed text) | Kept until handled | Delete handled alerts after 90 days |
| Notices | Kept indefinitely | Delete after 90 days |
| Request record | Kept per Eko's existing policy | To be decided by Eko |

## 8. Security safeguards

- Data file encrypted at rest (AES-256-GCM). The server refuses to start without `DATA_KEY`.
- Operator counter routes need a counter-specific login. Customer routes need a verified mobile session.
- Logins are rate limited on the login route.
- Known gap: operator logins are shared per counter, so an individual operator cannot be
  identified in the audit trail. Needs per-operator accounts.

## 9. Customer rights

| Right | Current support | Gap |
|---|---|---|
| Access their own requests and notices | Yes: `GET /api/my-requests` and `GET /api/notifications` | None for requests and notices |
| Correction | Partly: a customer can submit a new request | No way to edit a submitted request |
| Erasure | **None.** No function deletes a customer's data. | Needs a delete function that removes a customer's requests, notices, and request IDs in the closure log |
| Grievance | Phone and email shown on the customer page | Needs a tracked grievance process |

## 10. Breach response

**Not yet written.** Eko needs a documented process for detecting, assessing, and reporting a
personal data breach, and for telling affected customers. The Board should approve it before
real data goes live.

## 11. Open items before real data

1. Eko legal and DPO review of this document.
2. Hosting agreement with the provider (if hosted).
3. Customer-facing notice about the agent (section 5).
4. Erasure function (section 9).
5. Retention deletion job (section 7).
6. Per-operator accounts (section 8).
7. Breach response process (section 10).
8. Aggregated report, with the minimum-group rule (section 4).
