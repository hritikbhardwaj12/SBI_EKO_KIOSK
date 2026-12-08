<p align="center">
  <img src="docs/assets/eko-logo.png" alt="Eko" height="56"/>
</p>

<h1 align="center">SBI Eko Kiosk: AI Management Platform</h1>

<p align="center">
  A customer and operator platform for Eko's SBI Customer Service Points (CSPs):
  find a kiosk that is open and has cash, submit a service request, track it, and get help in your own language.
</p>

<p align="center">
  <a href="https://YOUR-SERVICE.onrender.com/customer.html"><b>Live customer portal</b></a> ·
  <a href="https://YOUR-SERVICE.onrender.com/locator.html"><b>CSP locator</b></a> ·
  <a href="https://YOUR-SERVICE.onrender.com/operator.html"><b>Operator dashboard</b></a>
</p>

> **Status: working prototype.** Core flows run end to end and are covered by 123 automated tests. Real SMS OTP, production
> storage and a native-speaker review of the translations are still open. See [Completion checklist](#completion-checklist).

---

## Contents

1. [Goal](#goal)
2. [System definition](#system-definition)
3. [What it does today](#what-it-does-today)
4. [Demo walkthrough](#demo-walkthrough)
5. [Run it locally](#run-it-locally)
6. [Configuration](#configuration)
7. [Deploy on Render](#deploy-on-render)
8. [Tests](#tests)
9. [Repository layout](#repository-layout)
10. [Agent specifications](#agent-specifications)
11. [Definition of Done](#definition-of-done)
12. [Completion checklist](#completion-checklist)
13. [Known limits](#known-limits)
14. [Security and privacy](#security-and-privacy)

---

## Goal

Customers at an SBI Eko kiosk should not have to guess whether a counter is open, has cash, or will take their request.
The platform:

- **Shows what is true now.** Open or closed, cash on hand, and how fresh that information is. Hours and holidays are
  computed deterministically; the AI never does the status or distance maths.
- **Takes the request before the customer arrives.** Withdrawal, deposit, transfer and account-opening slips are filled in
  online, checked for errors, and sent to the counter's queue.
- **Does not leave anyone stuck.** If a counter closes with requests waiting, customers get a reason and a few choices.
- **Works in the customer's language and by voice.** The same screens can be driven by speech or typing, in 11 Indian
  languages on the page.

Operators keep control. Nothing is paid out or submitted on the customer's behalf: the customer reviews the slip, and the
counter verifies the request before serving it.

---

## System definition

```mermaid
flowchart LR
    C[Customer<br/>customer.html · locator.html] -->|requests, slips, OTP| S[Node.js server<br/>server/server.js]
    C -->|speech or text| Z[Zero UI assistant<br/>zero_ui.js + zero-ui.js]
    Z -->|intent + slots| S
    O[CSP operator<br/>operator.html] -->|status, cash, queue| S
    H[Helpdesk / Area manager] -->|alerts, audit| S
    S --> DB[(data.json<br/>AES-256-GCM encrypted)]
    S --> ORCH[Orchestrator + 6 agents<br/>agents.js · locator/ · contingency.js]
    ORCH --> DB
    ORCH -. optional .-> AI[(Claude / Gemini<br/>tool-calling, if keys set)]
    S -. optional .-> SMS[(SMS provider<br/>live OTP)]
```

| Part | Role | Where |
|---|---|---|
| Customer portal | Services, slips, OTP sign-in, profile, notifications, multilingual UI | `server/public/customer.html` |
| Zero UI assistant | Voice or text requests that open the right screen and fill fields. Never submits. | `server/zero_ui.js`, `server/public/zero-ui.js`, `zero-ui.css` |
| CSP locator | Conversational nearest-open-CSP search with deterministic hours and distance | `server/locator/` |
| Operator dashboard | Counter status, cash float, heartbeat, request queue, verification | `server/public/operator.html` |
| Orchestrator and agents | Routes intents to the six agents; advisor, form assist, closure handling | `server/orchestrator.js`, `agents.js`, `advisor.js`, `form_assist.js`, `contingency.js` |
| Storage | One JSON file, encrypted at rest. PostgreSQL schema exists but is not wired in yet. | `server/db.js`, `server/locator/schema.sql` |

---

## What it does today

**Customers**
- Find nearby CSPs (GPS or PIN/landmark), see open/closing-soon/closed status, distance and cash freshness.
- Browse the Services catalogue (44+ services) and the CSP directory, with status filters.
- Fill slips for **cash withdrawal** (limit ₹30,000 per day), **cash deposit** (limit ₹50,000), **money transfer** (NEFT/RTGS)
  and **new account opening**. Form assist checks fields as you type, flags likely mistakes, and reuses your own history.
- Review a slip before it is sent. **Back** returns to the form with your values kept. **Withdraw** cancels a request
  you no longer need, as long as the counter has not started it.
- Sign in with a mobile OTP, then see your requests, their status, and notifications (including closure choices).
- Give feedback on a counter's service and behaviour. Helpdesk alerts escalate critical issues.
- **Zero UI assistant:** speak or type, e.g. "I want to withdraw 2000", "find the nearest kiosk", "show kiosks open now",
  "check my status", "register a complaint". It opens the right screen, fills what was said, and reads the reply aloud.
  Works in English and Hindi with speech input; other languages use the page's translations and fall back to English for
  assistant text.

**Operators**
- Sign in to their counter with a per-counter password.
- Toggle open/closed, set a reason, update cash and opening float, send heartbeats, and send notices to customers.
- Verify and serve requests. Requests withdrawn by a customer appear as "Withdrawn by customer".

**Platform**
- Closure handling: when a counter closes with requests waiting, customers are offered a move to a nearby CSP, to wait, or
  to cancel. A worker runs every 60 seconds and after each choice. See [docs/closure-agent/](docs/closure-agent/README.md).
- Audit trail on requests and a helpdesk alert view.

---

## Demo walkthrough

Use this to check the prototype in about five minutes.

1. **Open the customer portal** (`/customer.html`). On the home screen, tap **CSP Near Me**, or use the Zero UI bar at the bottom.
2. **Find a kiosk.** Allow location, or say "find the nearest kiosk". Open kiosks are listed first, with cash freshness.
3. **Start a withdrawal.** Pick a kiosk, then **Cash Withdrawal**. Sign in with your mobile number and the OTP. (The demo
   code works only on a local or isolated demo server, see [Configuration](#configuration).)
4. **Try the assistant.** Say or type "I want to withdraw 2000 and my name is Ravi Kumar". The form opens with the amount and
   name filled. It is not submitted.
5. **Review and send.** Tap **Review**, check the slip, and submit. Use **Back** to change anything.
6. **Check status.** My Generated Slips shows the request. **Withdraw** cancels it while the counter has not started it.
7. **Operator view** (`/operator.html`). Sign in to that counter, open its queue, verify the request, and serve it.
8. **Closure path (optional).** Close a counter that has requests waiting, then sign in as a customer on those requests to see the choices.

---

## Run it locally

Requires Node.js 18 or later (tested on Node 22).

```bash
cd server
cp .env.example .env          # then fill in the values (see Configuration)
node server.js                # http://localhost:5000
```

Open `http://localhost:5000/customer.html`, `/locator.html` or `/operator.html`.

Generate the data key once and put it in `server/.env`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

For a local demo without SMS, set `MOCK_OTP_ENABLED=true`. The fixed code `123456` then signs in any valid mobile number.
The server refuses to start with this set on Render or in production.

---

## Configuration

Set these in `server/.env` locally, or in the host's environment. Never commit real values. Defaults are in
[`server/.env.example`](server/.env.example).

| Variable | Required | Purpose |
|---|---|---|
| `DATA_KEY` | **Yes** | 64 hex characters (or a long passphrase). Encrypts `data.json`. The server will not start without it. |
| `OPERATOR_PASSWORDS` | For operators | JSON object `{"<CSP-ID>": "<password>"}`. One password per counter. |
| `MOCK_OTP_ENABLED` | Demo only | `true` allows the fixed demo code `123456`. Refused on hosted servers. |
| `HOSTED_DEMO_MODE` | Demo service only | Must be `true` to allow `MOCK_OTP_ENABLED` on Render. Never set on the real service. |
| `SMS_PROVIDER_URL`, `SMS_PROVIDER_KEY` | For live OTP | SMS gateway for real OTPs. Without them the server runs in mock mode. |
| `PRIMARY_AI_KEY`, `PRIMARY_AI_MODEL` | Optional | Claude key and model for the locator planner and the Zero UI classifier. Without it, rule-based fallbacks are used. |
| `SECONDARY_AI_KEY`, `SECONDARY_AI_MODEL` | Optional | Gemini key and model, used when `AI_PROVIDER` selects it. |
| `AI_PROVIDER` | Optional | `auto` (default), `primary`, `secondary` or `rules`. |
| `LOCATOR_MAX_STEPS` | Optional | Max tool-calling steps per locator turn (default 12). |
| `CSP_STALE_HOURS` | Optional | Hours before a counter's verification is flagged stale (default 72). |
| `GOOGLE_MAPS_KEY` | Optional | Driving distances via Google Distance Matrix. Haversine distance is used without it. |
| `DATABASE_URL` | Not used yet | Reserved for the PostgreSQL/PostGIS repository. The server still reads `data.json`. |
| `PORT` | Optional | Defaults to 5000. Render sets this itself. |

---

## Deploy on Render

Create a **Web Service** from this repository:

| Setting | Value |
|---|---|
| Branch | `main` |
| Root directory | `server/` |
| Build command | `npm install` (no runtime dependencies are needed; `npm install` is safe to run) |
| Start command | `node server.js` |
| Environment | the variables in [Configuration](#configuration). Set `DATA_KEY` and `OPERATOR_PASSWORDS`. |

Notes:
- Render serves HTTPS, which the browser needs before it allows microphone access for the Zero UI assistant.
- `data.json` is git-ignored. Without a persistent disk it resets on each deploy, so do not treat hosted data as permanent.
- Auto-deploy runs on pushes to `main` that change files under `server/`.

---

## Tests

```bash
cd server
node --test *.test.js locator/*.test.js    # 123 tests, all passing
node --test zero_ui.test.js                # Zero UI intent rules only (11 tests)
```

| Area | Tests | Covers |
|---|---|---|
| Locator | `locator/locator.test.js` | Hours, holidays, split shifts, distance ranking, fallbacks |
| Closure and contingency | `contingency.test.js` | Closure choices, timers, notices |
| Advisor | `advisor.test.js` | Processing-time estimates and SLA |
| Form assist | `form_assist.test.js` | Field checks, autofill, name matching |
| Storage | `db.test.js`, `demo_seed.test.js` | Encryption round-trip, demo seed data |
| OTP | `sms_otp.test.js` | Expiry, attempt limits, send limits |
| Zero UI | `zero_ui.test.js` | Multilingual phrases, amounts, account masking, AI fallback |

The Zero UI screens were also checked in headless Microsoft Edge (34 browser checks, including language switching and
the form-filling flows). That browser script is not part of the repository yet.

---

## Repository layout

```
SBI_EKO_KIOSK/
├── README.md                  this file
├── AGENTS.md                  what each agent does, its inputs, outputs and limits
├── SOUL.md                    principles every agent and screen follows
├── TOOLS.md                   tools, API endpoints and external services
├── MEMORY.md                  what is stored, for how long, and where
├── docs/
│   ├── assets/                logo and images
│   └── closure-agent/         full specification of the closure contingency agent
└── server/
    ├── server.js              HTTP server and API routes
    ├── db.js                  encrypted JSON storage
    ├── orchestrator.js        intent routing across agents
    ├── agents.js              six agents
    ├── advisor.js             processing-time estimates
    ├── form_assist.js         slip checks and autofill
    ├── contingency.js         closure choices and the 60-second worker
    ├── sms_otp.js             OTP issue and check
    ├── zero_ui.js             Zero UI intent rules and optional classifier
    ├── locator/               CSP locator agent (tools, planner, status, search)
    ├── public/                customer, operator and locator pages, slip and translation scripts
    └── *.test.js              automated tests
```

---

## Agent specifications

These root files define the agents and the platform. Read them before you change behaviour.

| File | Question it answers |
|---|---|
| [AGENTS.md](AGENTS.md) | What does each agent do, for whom, with which inputs, and where does it stop? |
| [SOUL.md](SOUL.md) | How must every agent talk to customers and operators? |
| [TOOLS.md](TOOLS.md) | Which tools, endpoints and external services can it use? |
| [MEMORY.md](MEMORY.md) | What does the system remember, for how long, and what is never stored? |
| [docs/closure-agent/](docs/closure-agent/README.md) | Full specification of the closure contingency agent (with its own agents, tools, workflow and privacy notes). |

---

## Definition of Done

A change is done when all of these hold. Reviewers check them before merge.

1. **Behaviour:** the feature does what its request says, for the customer and the operator where both are affected.
2. **Tests:** `node --test *.test.js locator/*.test.js` passes with no failures, and new logic has tests.
3. **Browser check:** a UI change has been opened in a browser on the customer and/or operator page, on a phone-width
   screen, with at least one non-English language if the change shows customer text.
4. **No money moves without the customer:** nothing submits a slip, changes a cash balance or serves a request without the
   customer's or operator's explicit action.
5. **Fallbacks work:** the feature still works with no AI key, no SMS provider and no speech support, using the rule or
   typed path.
6. **Security and privacy:** no secrets, `.env` files or `data.json` are committed. Logs record outcomes, not customer
   messages, locations or account numbers. New customer data is encrypted in `data.json`.
7. **Accessibility:** controls have labels, tap targets are at least 44 px, and text is not the only signal for status.
8. **Docs:** the README, `.env.example`, and the relevant spec file (AGENTS, SOUL, TOOLS or MEMORY) match the code.
9. **Deployable:** the change runs on a fresh `node server.js` with only `DATA_KEY` set, and on Render's HTTPS URL.

---

## Completion checklist

**Built and tested**

- [x] Customer: services, slips for four service types, review with Back, withdraw, OTP sign-in, notifications
- [x] Customer: 11-language page translation (customer flow); Hindi and English for the assistant
- [x] Locator: conversational search, deterministic hours/holidays/distance, fallbacks (covered by `locator/locator.test.js`)
- [x] Operator: per-counter login, status, cash float, heartbeat, queue, verification
- [x] Closure contingency: choices, 60-second worker, audit trail
- [x] Zero UI assistant: speech and text, opens and fills existing forms, never submits (11 unit tests, 34 browser checks)
- [x] Encrypted storage (AES-256-GCM)

**Open before a production launch**

- [ ] Live URL on Render confirmed and linked at the top of this README (replace `YOUR-SERVICE`)
- [ ] Eko logo added at `docs/assets/eko-logo.png`
- [ ] Live SMS provider configured and tested (`SMS_PROVIDER_URL`, `SMS_PROVIDER_KEY`)
- [ ] Persistent storage: move from `data.json` to PostgreSQL/PostGIS (schema and repository class exist; not wired in)
- [ ] Native-speaker review of Odia, Malayalam, Punjabi and Kannada text (and Hindi for the assistant)
- [ ] Zero UI tested with a live `PRIMARY_AI_KEY` (only the rule path and the fallback have run)
- [ ] Speech tested on Android and iOS browsers as well as desktop Chrome and Edge
- [ ] Browser check script for the customer and operator flows added to the repository
- [ ] Operator and helpdesk accounts and passwords set by the bank, not the demo values

---

## Known limits

- **Speech depends on the browser.** Chrome and Edge send audio to Google for recognition. Support for Odia and some other
  languages is limited; typing always works.
- **Assistant text is English and Hindi only.** Other languages show English assistant messages. Speech recognition still uses
  the selected language.
- **Printed bank slips stay in English**, as the operator and bank read them in that form.
- **Storage is a single encrypted file.** It suits a prototype, not several servers writing at once.
- **Demo data is fictional.** The seeded CSPs and customers are not real.

---

## Security and privacy

- Personal data is encrypted at rest with `DATA_KEY`. Keep this key out of the repository and back it up separately: losing
  it makes `data.json` unreadable.
- Operator passwords are set per counter in `OPERATOR_PASSWORDS`, not stored in code.
- OTPs expire after 5 minutes, allow 5 wrong attempts, and 5 sends per mobile per hour.
- When an AI key is set, the Zero UI classifier masks account numbers before the request text is sent to the provider.
  The customer's location is not sent with it.
- The assistant and locator logs record the outcome only, not the words customers say or their locations.
- Data protection duties are set out in [docs/closure-agent/PRIVACY_DPDP.md](docs/closure-agent/PRIVACY_DPDP.md).

To report a security issue, do not open a public issue; contact the repository owner directly.
