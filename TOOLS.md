# TOOLS.md: tools, endpoints and external services

This file lists what the agents and the pages can call. Paths are relative to the server, for example
`POST /api/zero-ui/interpret`. Authentication is noted per route.

## Authentication

| Who | How they prove it | Lifetime |
|---|---|---|
| Customer | OTP to a verified mobile number (`/api/auth/otp/send`, then `/verify`). Returns a bearer token. | Stored in `data.json`; there is no expiry in the code yet (see [MEMORY.md](MEMORY.md)). |
| Operator | Per-counter password (`POST /api/operator/login`). Returns a bearer token. | 12 hours, held in memory. Lost on restart. |
| Helpdesk | Operator-level sign-in. Used for alerts and audit logs. | As for operators. |
| Anyone | No sign-in. Used for public information and the assistant's intent route. | Rate-limited per address. |

## Customer and public endpoints

| Method and path | Purpose | Auth |
|---|---|---|
| `GET /api/health` | Health check. Returns status and version. | None |
| `GET /api/auth/config` | Tells the page whether demo mode is on. | None |
| `POST /api/auth/otp/send`, `POST /api/auth/otp/verify` | Mobile OTP sign-in. | None (to send) |
| `GET /api/csps` | Counter directory with status and cash. | None |
| `GET /api/csp/:id/summary`, `GET /api/csp/:id/availability` | One counter's status and reasons. | None |
| `GET /api/my-requests` | The signed-in customer's own requests. | Customer |
| `POST /api/my-requests/:id/withdraw` | Withdraw the customer's own request (not after the operator has started it). | Customer |
| `POST /api/service-requests` (via `/api/agents/service-request`) | Submit a slip for the operator's queue. | Customer |
| `POST /api/form-assist/check`, `GET /api/form-assist/autofill` | Check a slip as typed; offer autofill from the customer's own history. | Customer |
| `GET /api/service-requests/:id/history-check` | Compare a request with the customer's own history. | Customer |
| `POST /api/contingency/:id/choose` | Customer chooses MOVE, WAIT or CANCEL after a closure. | Customer |
| `GET /api/notifications`, `POST /api/notifications` | Read notices for the customer; operators post notices. | Customer or operator |
| `POST /api/agents/feedback`, `GET /api/agents/feedback` | Submit feedback on a counter; read summary. | None to submit |
| `POST /api/agents/customer-assistance` | Ask the Customer Assistance Agent a question. | None |
| `POST /api/zero-ui/interpret` | Turn a spoken or typed request into an intent and slots. Rate limit 120 per minute per address. | None |

## Locator endpoints

| Method and path | Purpose |
|---|---|
| `POST /api/locator/chat` | One conversational turn with the CSP Locator Agent. Rate limit 30 per minute per address. |
| `GET /api/locator/csps` | Counters for the map list. |
| `GET /api/locator/feedback`, `POST /api/locator/feedback` | Customer reports on a counter. |
| `POST /api/locator/feedback/:id/review` | Operator review of a report (operator sign-in). |
| `GET /api/agents/csp-locator` | Locator agent information. |
| `GET /api/distances` | Distances from a point to counters. |

## Operator endpoints (operator sign-in required)

| Method and path | Purpose |
|---|---|
| `GET /api/service-requests`, `PATCH /api/service-requests/:id/status` | Queue and verification. |
| `PATCH /api/service-requests/:id/details` | Operator corrections to a slip, logged in the audit trail. |
| `GET /api/csp/:id/queue` | One counter's queue. |
| `PATCH /api/csps/:id`, `PATCH /api/csp/:id/availability` | Status, reason and availability. |
| `POST /api/csp/:id/heartbeat` | Keeps the counter marked as live. |
| `POST /api/csp/:id/opening-float` | Opening cash float. |
| `GET /api/audit-logs` | Audit trail. |
| `GET /api/helpdesk/alerts`, `POST /api/helpdesk/alerts/:id/handled` | Cases that need a person. |

## Agent tools (CSP Locator, 13 validated tools)

The locator model may call only these. Each has typed inputs and a deterministic output.

| # | Tool | Input | Output |
|---|---|---|---|
| 1 | `get_current_datetime` | none | Current IST date, weekday, time |
| 2 | `get_user_location` | none | Whether a location is available, and how precise it is |
| 3 | `search_csp_by_area` | `query` (2 to 60 characters) | Matching count and approximate centre |
| 4 | `search_csp_by_location` | `radiusKm` (2, 5 or 10) | Counters within the radius |
| 5 | `calculate_distance` | `cspId` | Straight-line distance in km |
| 6 | `get_csp_operating_hours` | `cspId` | Hours, working days, Sunday rule, holidays |
| 7 | `check_csp_open_status` | `cspId`, optional time and day | Status code, label, detail and freshness |
| 8 | `filter_csp_by_distance` | `radiusKm` (2, 5 or 10) | Narrower pool |
| 9 | `filter_csp_by_operating_status` | `mode`, optional time and day | Pool filtered by open status |
| 10 | `sort_csp_results` | `by` (recommended or distance) | Ordered list |
| 11 | `expand_search_radius` | `toKm` (5 or 10) | Wider pool; never narrower |
| 12 | `get_csp_details` | `cspId` | Address, landmark, phone, hours, services |
| 13 | `get_customer_feedback` | `cspId` | Rating summary and pending review count |

## Zero UI tools

The assistant has no model tools. Its route is a fixed set of intents:

| Intent | Browser action |
|---|---|
| `WITHDRAW`, `DEPOSIT`, `TRANSFER`, `OPEN_ACCOUNT` | Opens the form for the chosen counter and fills amount or name. Does not submit. |
| `FIND_CSP`, `OPEN_NOW` | Opens the finder, or the directory with the Open filter. |
| `SERVICES`, `CHECK_STATUS`, `COMPLAINT`, `SUPPORT`, `GO_HOME` | Opens the matching screen. |
| `HELP_QUESTION` | Shows the Customer Assistance answer. |
| `EXIT` | Collapses the assistant. |
| `UNKNOWN` | Explains what it can do. |

## External services (all optional, all server-side)

| Service | Used for | Set by | Without it |
|---|---|---|---|
| Anthropic Claude | Locator planner; Zero UI classifier | `PRIMARY_AI_KEY`, `PRIMARY_AI_MODEL` | Rule planner and rule-based intents |
| Google Gemini | Locator planner (when selected) | `SECONDARY_AI_KEY`, `SECONDARY_AI_MODEL`, `AI_PROVIDER` | Not used |
| Google Distance Matrix | Driving distances | `GOOGLE_MAPS_KEY` | Straight-line distance |
| SMS gateway | Live OTP | `SMS_PROVIDER_URL`, `SMS_PROVIDER_KEY` | Mock mode, which needs the demo flag and is refused on hosted servers |
| Leaflet (unpkg CDN) | Map on the locator page | none | The page falls back to a coordinate list |
| Browser speech (Web Speech API) | Speech input and spoken replies | none; needs HTTPS and a supporting browser | Typing only |

## Rules for adding a tool

1. A tool has a name, typed inputs, a deterministic output, and a test.
2. A tool that changes data must be a route with the right sign-in, and must write an audit entry.
3. An AI model may call a tool only from the registry above. It must not be given raw database access.
4. A tool result that is an error is returned as an error. It is not replaced with a guess.
