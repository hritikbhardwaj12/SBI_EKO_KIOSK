# AI-Powered Nearby CSP Locator Agent (Eko Kiosk Banking)

A modular, goal-oriented AI agent that helps banking customers discover the most suitable **Customer Service Points (CSPs)** based on location, operating schedules, live operational status, data freshness, and user preferences.

Customer UI: `/locator.html` (also linked from the Customer Portal home screen `/customer.html`).

---

## Architecture Overview

```mermaid
flowchart TD
    U[Customer Natural-Language Query + Optional GPS / Radius] --> O[AgentOrchestrator<br/>orchestrator.js]
    O --> IP[IntentParser<br/>intent.js]
    O --> MEM[AgentMemoryService<br/>memory.js]
    O --> PL{AgentPlanner<br/>planner.js}
    PL -->|PRIMARY_AI_KEY| CL[primary AI Tool-Calling Loop]
    PL -->|SECONDARY_AI_KEY| GM[secondary AI Function-Calling Loop]
    PL -->|No Key / API Failure| RL[Deterministic Rule Planner]
    CL & GM & RL --> TR[ToolRegistry<br/>tools.js<br/>13 Validated Tools]
    TR --> LOC[LocationService<br/>location.js]
    TR --> SRCH[CspSearchService<br/>search.js]
    TR --> DIST[DistanceService<br/>distance.js]
    TR --> STAT[OperatingHoursService<br/>status.js]
    SRCH & LOC --> REPO[CspRepository<br/>repository.js]
    REPO --> JSON[JSON + 20 Mock CSPs<br/>dataset.js / data.json]
    REPO -.->|Production Swap| PG[(PostgreSQL + PostGIS<br/>schema.sql)]
    TR --> EVAL{Results Sufficient?}
    EVAL -->|No / Radius Empty| REPLAN[Replan: Expand 2 → 5 → 10 km]
    REPLAN --> TR
    EVAL -->|Yes / Max Iterations| FB[FallbackHandler<br/>fallback.js]
    FB --> RESP[Grounded Response Composer<br/>+ Activity Summary + Map Data]
```

### Module Structure

| Module | File | Responsibility |
|---|---|---|
| **CspLocatorAgent** | `server/locator/agent.js` | Public agent entrypoint and exports |
| **AgentOrchestrator** | `server/locator/orchestrator.js` | Controlled execution loop, grounding, response composition |
| **IntentParser** | `server/locator/intent.js` | Extracts open-now, after-time, weekday/Sunday, PIN, landmark, compare, alternative, and radius criteria |
| **AgentPlanner** | `server/locator/planner.js` | primary AI / secondary AI tool-calling planners + deterministic rule planner |
| **ToolRegistry** | `server/locator/tools.js` | 13 validated tools, per-turn read cache, duplicate stateful guard |
| **CspSearchService** | `server/locator/search.js` | Radius search, status filtering, comparison builder |
| **LocationService** | `server/locator/location.js` | Coordinate validation and PIN/locality/landmark resolution |
| **DistanceService** | `server/locator/distance.js` | Haversine distance calculation and deterministic ranking |
| **OperatingHoursService** | `server/locator/status.js` | Deterministic status (`OPEN`, `CLOSING_SOON`, `CLOSED`, `TEMPORARILY_UNAVAILABLE`, `UNKNOWN`), split shifts, per-weekday schedules, holidays, and staleness detection |
| **CspRepository** | `server/locator/repository.js` | Abstracts storage (`JsonCspRepository` & `PostgresCspRepository`) |
| **AgentMemoryService** | `server/locator/memory.js` | Ephemeral session memory (30m TTL; location 15m TTL; rejected CSP history & preferences) |
| **FallbackHandler** | `server/locator/fallback.js` | Graceful handling of denied GPS, unknown areas, empty radii, DB outages, stale data, and max steps |
| **Database Schema** | `server/locator/schema.sql` | PostgreSQL + PostGIS DDL (`csps`, `csp_feedback`, GIST index) |

---

## Tool Reference (13 Tools)

| # | Tool Name | Input | Deterministic Output |
|---|---|---|---|
| 1 | `get_current_datetime` | none | Current IST date, weekday, clock time, minutes |
| 2 | `get_user_location` | none | Availability, GPS vs approximate flag, source |
| 3 | `search_csp_by_area` | `query` (2–60 chars) | Matching CSP count and approximate centroid |
| 4 | `search_csp_by_location` | `radiusKm` (`2`, `5`, `10`) | Pool of CSPs within radius (excluding rejected CSPs) |
| 5 | `calculate_distance` | `cspId` | Haversine distance in km |
| 6 | `get_csp_operating_hours` | `cspId` | Hours, working days, Sunday flag, holidays, timezone |
| 7 | `check_csp_open_status` | `cspId`, optional `atTime`, `day` | Deterministic status code/label/detail/staleness |
| 8 | `filter_csp_by_distance` | `radiusKm` (`2`, `5`, `10`) | Filters pool to tighter radius |
| 9 | `filter_csp_by_operating_status` | `mode` (`open_now`, `open_at`, `open_on_day`, `any`), optional `atTime`, `day` | Filters candidates deterministically |
| 10 | `sort_csp_results` | `by` (`recommended` \| `distance`) | Orders candidates (open first, then nearest) |
| 11 | `expand_search_radius` | `toKm` (`5` \| `10`) | Widens search radius upward only |
| 12 | `get_csp_details` | `cspId` | Address, landmark, phone, hours, services, verification timestamp |
| 13 | `get_customer_feedback` | `cspId` | Rating summary and pending review count |

---

## Deterministic Status & Safety Rules

- **No LLM Math/Status**: Distances, IST clock parsing, working days, holidays, split shifts, and `OPEN`/`CLOSED`/`UNKNOWN` status are strictly computed in deterministic code.
- **Schedule Overrides Stale DB Flags**: Even if a CSP record says `status: OPEN`, if the schedule or holiday says it is closed, `OperatingHoursService` marks it `CLOSED`.
- **Unknown Hours Never Assumed Open**: Missing or unparseable operating hours always yield `UNKNOWN` and are excluded from `open_now`/`open_at` recommendations.
- **Data Freshness**: Records unverified for > `CSP_STALE_HOURS` (default `72` hours) are flagged with `stale: true` and a customer warning.
- **Feedback Isolation**: Customer reports (`POST /api/locator/feedback`) are saved as `PENDING_REVIEW` and never automatically alter official CSP data.
- **Privacy**: Precise coordinates remain in short-lived memory only (15 minutes), never written to disk or console logs.

---

## HTTP Endpoints

- `POST /api/locator/chat` — `{ sessionId, message, location?: { lat, lng }, radiusKm? }`
- `GET /api/locator/csps` — All CSP coordinates and current deterministic status for map pins
- `POST /api/locator/feedback` — Submit customer feedback (`CLOSED`, `WRONG_LOCATION`, `HARD_TO_FIND`, `HOURS_WRONG`, `OTHER`)
- `GET /api/locator/feedback` — Inspect submitted reports awaiting review

---

## Running, Testing & Deployment

1. Configure environment variables (copy `server/.env.example` to `server/.env`):
   - Set `PRIMARY_AI_KEY` or `SECONDARY_AI_KEY` for LLM tool-calling, or leave unset to run the deterministic rule planner.
   - Optionally configure `DATABASE_URL` and apply `server/locator/schema.sql` to PostgreSQL + PostGIS for production geospatial queries.
2. Start the server:
   ```bash
   cd server
   node server.js
   ```
   Open `http://localhost:5000/locator.html` (or access it from `http://localhost:5000/customer.html`).
3. Run the automated test suite (covers all 20 required scenarios):
   ```bash
   node --test server/locator/locator.test.js
   ```
