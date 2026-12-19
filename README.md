<p align="center">
  <img src="docs/assets/eko-logo.svg" alt="Eko" height="56"/>
</p>

<h1 align="center">SBI Eko Kiosk: AI Management Platform</h1>

<p align="center">
  <a href="https://YOUR-SERVICE.onrender.com/customer.html"><b>Customer portal</b></a> ·
  <a href="https://YOUR-SERVICE.onrender.com/locator.html"><b>CSP locator</b></a> ·
  <a href="https://YOUR-SERVICE.onrender.com/operator.html"><b>Operator dashboard</b></a>
</p>

> **Status: working prototype.** Core flows run end to end. 122 of 123 automated tests pass; one locator learning test fails (see Known limits). Open items are listed at the bottom.

## Goal

Customers at an SBI Eko kiosk can see which counter is open and has cash, file a service slip before they visit, and get
a clear choice if their counter closes. Operators keep control: nothing is submitted or paid out without a person's action.

## System

```mermaid
flowchart LR
    C[Customer<br/>customer.html · locator.html] -->|requests, slips, OTP| S[Node.js server<br/>server/server.js]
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
| CSP locator | Conversational nearest-open-CSP search with deterministic hours and distance | `server/locator/` |
| Zero UI assistant | Speech or text request that opens the matching screen and fills the form. Never submits. | `server/zero_ui.js`, `server/public/zero-ui.js` |
| Operator dashboard | Counter status, cash float, heartbeat, request queue, verification | `server/public/operator.html` |
| Orchestrator and agents | Routes intents to the six agents; advisor, form assist, closure handling | `server/orchestrator.js`, `agents.js`, `advisor.js`, `form_assist.js`, `contingency.js` |
| Storage | One JSON file, encrypted at rest. PostgreSQL schema exists but is not wired in yet. | `server/db.js`, `server/locator/schema.sql` |

## Demo

1. Open `/customer.html` and find a kiosk, or open `/locator.html` and ask for the nearest open one.
2. Pick a kiosk, then a service (for example **Cash Withdrawal**). Sign in with your mobile number and OTP.
3. Fill the slip, tap **Review**, and submit. **Back** and **Withdraw** are available until the counter starts the request.
4. Open `/operator.html`, sign in to that counter, and verify and serve the request.

## Run locally

Requires Node.js 18 or later.

```bash
cd server
cp .env.example .env        # fill in DATA_KEY at least
node server.js              # http://localhost:5000
```

Generate `DATA_KEY` with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

## Configuration

Full list in [`server/.env.example`](server/.env.example). The ones that matter:

| Variable | Purpose |
|---|---|
| `DATA_KEY` | **Required.** Encrypts `data.json`. The server will not start without it. |
| `OPERATOR_PASSWORDS` | JSON map `{"<CSP-ID>": "<password>"}`. Needed to sign in as an operator. |
| `SMS_PROVIDER_URL`, `SMS_PROVIDER_KEY` | Live OTP. Without them, the server runs in mock mode. |
| `MOCK_OTP_ENABLED` | Demo only: accepts the fixed code `123456`. Refused on hosted servers. |
| `PRIMARY_AI_KEY` | Optional. Enables the Claude planner for the locator. Rule planner is used without it. |

## Deploy on Render

- Root directory `server/`, branch `main`, start command `node server.js`.
- Set `DATA_KEY` and `OPERATOR_PASSWORDS` in the environment.
- `data.json` is git-ignored. Without a persistent disk it resets on each deploy.

## Tests

```bash
cd server
node --test *.test.js locator/*.test.js     # 123 tests
```

## Specifications

| File | Covers |
|---|---|
| [AGENTS.md](AGENTS.md) | What each agent does, its inputs, outputs and limits |
| [SOUL.md](SOUL.md) | Principles for how people are treated |
| [TOOLS.md](TOOLS.md) | Endpoints, locator tools, external services |
| [MEMORY.md](MEMORY.md) | What is stored, for how long, and what is never kept |
| [docs/closure-agent/](docs/closure-agent/README.md) | Full specification of the closure agent |

## Definition of Done

A change is done when:

1. It works for the customer and operator it affects, and `node --test *.test.js locator/*.test.js` passes.
2. A UI change has been checked in a browser on a phone-width screen.
3. Nothing submits a slip, moves cash or serves a request without a person's action.
4. It works with no AI key and no SMS provider.
5. No secrets, `.env` files or `data.json` are committed, and logs hold outcomes only.
6. The README and the relevant spec file match the code.

## Open items before launch

- [ ] Live Render URL added to the links at the top (replace `YOUR-SERVICE`)
- [ ] Live SMS provider configured and tested
- [ ] Move storage from `data.json` to PostgreSQL/PostGIS
- [ ] Native-speaker review of the translations
- [ ] Customer data retention rule defined
- [ ] Operator and helpdesk passwords set by the bank
- [ ] Fix the failing test `reports must be confirmed and recent to count` (`server/learning.test.js`)

## Known limits

- Storage is a single encrypted file: fine for a prototype, not for several servers writing at once.
- The locator's customer-report learning test currently fails; the rest of the suite passes.
- The locator has no management screen. Customer reports are reviewed only through the raw `GET /api/locator/feedback` endpoint.
- Demo data is fictional.
- Printed bank slips stay in English.

## Future work

Planned: a locator management screen for reviewing customer reports and editing CSP hours. Zero UI already opens and fills
screens from speech or text, and it never submits a slip without the customer's own tap.

## Security

Personal data is encrypted at rest with `DATA_KEY`; keep that key out of the repository and back it up separately.
Logs record outcomes, not what customers say or where they are. Data protection duties are in
[docs/closure-agent/PRIVACY_DPDP.md](docs/closure-agent/PRIVACY_DPDP.md).
