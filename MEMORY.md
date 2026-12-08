# MEMORY.md: what the platform remembers, and for how long

Memory here means anything kept between one request and the next: stored data, sessions, conversation state, and
rate counters. This file lists each one, its lifetime, and where it lives. A change that adds new memory needs a new line
here, and a note on who can read it.

## Stored data (encrypted at rest)

All records live in one file, `server/data.json`, encrypted with AES-256-GCM using the `DATA_KEY` secret. The file is
git-ignored and must never be committed. Without the key, the data cannot be read.

| Record | What it holds | Kept until |
|---|---|---|
| Service requests | Customer name and mobile, service type, counter, slip details (amount, account number, applicant details), status, audit trail | Not automatically deleted. A retention period is not yet set in code. |
| Customer sessions | Token, verified mobile number, time created | No expiry in the code yet. Sign-out does not remove it from the server (see Clearing memory). |
| Counters (CSPs) | Name, address, hours, status and reason, cash figure, last heartbeat, verification time | Updated in place by the operator |
| Feedback | Ratings, topic, comment, urgency, review status | Not automatically deleted |
| Notifications | Notices from operators and the closure worker; customer-specific notices carry the mobile number | Not automatically deleted |
| Helpdesk alerts | Cases raised for a person, with handled status | Until marked handled |
| Audit logs | Who did what to a request or a counter, and when | Not automatically deleted |
| Closure log | Closures by cause and length | Not automatically deleted |

**Open item:** a retention and deletion rule for customer data is not yet in code. See
[docs/closure-agent/PRIVACY_DPDP.md](docs/closure-agent/PRIVACY_DPDP.md) for the privacy obligations this must meet.

## Sign-in memory

| Memory | Where | Lifetime |
|---|---|---|
| Customer OTP | Server memory: hashed mobile and code, with attempt and send counts | 5 minutes. 5 wrong attempts void it. 5 sends per mobile per hour. 30 seconds between sends. Lost on restart. |
| Customer session token | `data.json` (`sessions`) and the browser's `sessionStorage` | The browser copy is removed at sign-out and when the tab closes. The server copy has no expiry and is not removed at sign-out. |
| Operator token | Server memory | 12 hours. Lost on restart, so operators sign in again after a deploy. |

## Conversation and location memory (CSP Locator)

| Memory | Where | Lifetime |
|---|---|---|
| Conversation state (last recommendation, rejected counters, radius, preferences) | Server memory, keyed by a session ID | 30 minutes of inactivity. Lost on restart. |
| Shared device location | Server memory, with the conversation | 15 minutes. Used only if the customer shared it. |

The locator stores what the customer chose to share, and only for these periods. It does not keep a history of where
customers were.

## Assistant memory (Zero UI)

- **Server:** none. Each request to `/api/zero-ui/interpret` is handled on its own.
- **Browser:** the transcript of the current assistant session is kept in the page only. It is gone when the page reloads.
- **Forms:** the amount, name and account number the customer said are filled into the form fields. They are saved only if
  the customer submits the slip, like any typed entry.
- **AI provider:** when `PRIMARY_AI_KEY` is set, the request text (with account numbers masked) is sent to the provider.
  What the provider keeps is governed by its own terms. Check them before enabling the key in production.

## Rate counters

| Route | Limit | Kept in |
|---|---|---|
| Locator chat | 30 requests per minute per address | Server memory, reset on restart |
| Zero UI interpret | 120 requests per minute per address | Server memory, reset on restart |

These counters are per address. Customers at one kiosk may share an address, so the limits are set with that in mind.

## Logs

- Logs record **outcomes**: an event name, the intent or mode, and a step count. They do not record the words a customer
  said, a location, an account number or a name.
- Logs are written to the host's console. On Render they are shown in the service's log view and are not kept by the app.

## What is never stored

- Customer words spoken to the assistant, outside the slip fields they fill in.
- Raw audio. Speech is converted to text in the browser.
- Device location beyond the 15-minute window.
- Passwords. Operator passwords are read from `OPERATOR_PASSWORDS` at each sign-in and are not written to `data.json`.
- AI provider keys. They are read from the environment and never written to disk by the app.

## Clearing memory

- **Customer:** sign out clears the browser copy only. The server keeps the session record until it is removed by hand. Closing the tab also clears the browser copy.
- **Operator:** sign out, or wait for the 12-hour expiry. A restart also clears it.
- **Locator:** wait 30 minutes, or start a new conversation.
- **Assistant:** reload the page.
- **Stored records:** there is no delete button for customers yet. Deletion must be done by the operator or the team, and
  logged, until the retention rule is built.
