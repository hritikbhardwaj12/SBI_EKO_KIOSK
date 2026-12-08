# SBI - Eko Kiosk AI Management Platform

An intelligent multi-agent platform designed to streamline banking kiosk operations, reduce Customer Service Point (CSP) operator workload, and assist customers with transparent cash availability, location discovery, and preliminary service intake.

## Key Features

1. **Central AI Orchestrator**:
   - Intent identification and task distribution.
   - Multi-agent coordination pipeline.
   - Fallback and human-in-the-loop escalation.
   - Compliance audit logging.

2. **Six Specialized AI Agents**:
   - **Agent 1: CSP Locator Agent** ([server/locator/](server/locator/README.md)): Goal-oriented AI locator with 13 validated tools, deterministic IST operating hours/holidays/freshness evaluation, conversational memory, interactive map + fallback radar, and primary AI/secondary AI/rule planning.
   - **Agent 2: Cash Availability Agent**: Evaluates indicative cash telemetry and freshness.
   - **Agent 3: Service Request Agent**: Structures preliminary KYC and service requests for operators.
   - **Agent 4: Customer Feedback Agent**: Categorizes complaints and flags critical issues to Area Managers.
   - **Agent 5: CSP Availability Management Agent**: Handles open/closed status, network downtime, and reminders.
   - **Agent 6: Customer Assistance Agent**: Answers banking FAQs, PMJDY rules, and document requirements.

3. **User Interfaces**:
   - **Customer Portal** (`/customer.html`): Interactive AI chat, nearby kiosk directory, and online service intake.
   - **Zero UI assistant** (on `/customer.html`): a voice or typed assistant that opens the right kiosk screen for what the customer says (for example "withdraw 2000", "find the nearest kiosk", "check my status"). It fills in the form but never submits: the customer still checks the slip and taps Review. Its rules are in [server/zero_ui.js](server/zero_ui.js); screens and speech are in [server/public/zero-ui.js](server/public/zero-ui.js).
   - **AI CSP Locator** (`/locator.html`): Mobile-first conversational CSP locator with Agent Activity panel, comparison view, interactive Leaflet map (with offline coordinate fallback), and customer issue reporting.
   - **CSP Operator Dashboard** (`/operator.html`): Live status toggling, cash telemetry sync, and request verification queue.
   - **Orchestrator Inspector**: Real-time audit logs and pipeline visualization.

## Quick Start & Testing

```bash
cd server
node server.js                       # Opens on http://localhost:5000 (try /locator.html and /customer.html)
node --test locator/locator.test.js  # Runs all 28 locator agent unit & scenario tests
node --test zero_ui.test.js          # Runs the Zero UI intent tests (multilingual phrases, amounts, AI fallback)
```
