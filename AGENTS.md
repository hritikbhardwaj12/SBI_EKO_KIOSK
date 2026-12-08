# AGENTS.md: the agents of the Eko Kiosk platform

This file says what each agent does, what it reads and writes, where it stops, and what it does not yet do well.
The closure contingency worker has its own full specification in [docs/closure-agent/](docs/closure-agent/README.md).

Read with: [SOUL.md](SOUL.md) (principles), [TOOLS.md](TOOLS.md) (tools and endpoints), [MEMORY.md](MEMORY.md) (what is remembered).

## The rule that overrides everything

**Agents advise, prepare and explain. People decide and act.** No agent:

- submits a slip, moves money, changes a cash balance or serves a request on a customer's or operator's behalf,
  except where the operator's own action in the dashboard does it;
- decides on its own that a counter is open or closed (the operator sets that);
- calculates distance, opening hours, holidays or status with a language model. That is deterministic code.

If an agent cannot tell, it says so and does not guess a status, an amount or a name.

## Who the agents serve

| Person | What they need |
|---|---|
| **Customer** | To know whether a kiosk is open and has cash, to file a request without a long visit, to track it, and to be told what happens if the kiosk closes. |
| **CSP operator** | A clear queue, a quick way to update status and cash, and notices that tell customers what to expect. |
| **Helpdesk / area manager** | Alerts for cases that need a person, and a record of closures and complaints. |
| **Eko operations** | Data to plan support and follow up with CSPs. |

## The agents

IDs match `server/agents.js`. The locator is in `server/locator/`.

### AGENT_1: CSP Locator Agent
- **Purpose:** find a suitable open CSP near the customer, from a message and an optional location.
- **Reads:** CSP records, operating hours, holidays, the device location if shared, and the conversation (kept 30 minutes; location 15 minutes).
- **Tools:** 13 validated tools (see [TOOLS.md](TOOLS.md)). The model can only call these.
- **Writes:** nothing. It returns a recommendation and map data.
- **Planner:** a Claude or Gemini tool-calling loop when a key is set; otherwise a deterministic rule planner.
- **Stops when:** no open CSP is found within 10 km, the location is denied, data is stale, or 12 steps are used. It then says so and offers the next option.
- **Output rule:** distances and open/closed status come from the tools, never from the model's own arithmetic.

### AGENT_2: Cash Availability Agent
- **Purpose:** report how much cash a counter reported, and whether that figure is recent enough to rely on.
- **Reads:** the counter's cash figure and when it was last updated.
- **Writes:** nothing.
- **Behaviour:** if the counter is not `OPEN`, it reports that no dispensing is available. If the figure is more than 90 minutes old, it says so and asks the customer to call ahead. If a target amount is given, it says whether the reported cash covers it.
- **Stops when:** there is no update time, or the counter is not open. It then reports that, not a guess.

### AGENT_3: Service Request Agent
- **Purpose:** turn a customer's slip into a request for the operator's queue.
- **Reads:** the slip, the customer's verified mobile number and the counter's data.
- **Writes:** a request with status `PENDING_OPERATOR_VERIFICATION` and an audit entry.
- **Checks made before it is sent (in the server and form assist):** required fields, the daily limits (withdrawal ₹30,000, deposit ₹50,000), the name against the customer's own history, and a warning when the amount differs from the customer's usual amount.
- **Stops when:** a check fails. The customer sees the reason and corrects the slip. The agent never edits an amount or a name itself.

### AGENT_4: Customer Feedback Agent
- **Purpose:** record a customer's rating and comment on a counter, sort it by topic, and set how urgently it needs review.
- **Reads:** the feedback form: service and behaviour ratings, a topic picked by the customer, and a comment.
- **Writes:** a feedback record with a category and urgency.
- **How it sorts:** the topic the customer picks wins. Without one, the comment is matched against keywords. A behaviour rating of 2 or below raises urgency to HIGH.
- **Known limit:** keyword matching is simple. It can misjudge a comment that uses other words. Urgency is a prompt for review, not a verified finding.

### AGENT_5: CSP Availability Management Agent
- **Purpose:** apply a counter's status change, reason and cash figure when the operator sends them.
- **Reads:** the operator's status, reason and cash update.
- **Writes:** the counter's status, reason and cash, with a time stamp. A cash figure below ₹15,000 is marked `LOW`.
- **Known gap:** a closure can be saved without a reason today. Reasons are shown to customers, so the operator should give one. Requiring a reason is on the open list in the README.

### AGENT_6: Customer Assistance Agent
- **Purpose:** answer common questions: documents for account opening, withdrawal limits, charges, typical kiosk hours, and how to use the platform.
- **Reads:** nothing from the database. Answers are fixed text matched by keywords.
- **Writes:** nothing.
- **Stops when:** no topic matches. It returns a short general answer that lists what it can do, and does not invent an answer.
- **Known gap:** the fixed answers are not checked automatically against current bank rules. Anyone changing a rule must update the text in `agents.js` too. Typical kiosk hours are general; a counter's own hours come from the locator.

### Closure Contingency Worker
- **Purpose:** when a counter closes with requests waiting, offer those customers clear choices: move to another CSP, keep waiting, or cancel.
- **Runs:** every 60 seconds, and once after each customer's choice.
- **Reads:** counter status and reason, holidays, last heartbeat, operating hours, and the waiting requests.
- **Writes:** a notice to each affected customer, the request's contingency record and audit trail, the closure log, and helpdesk alerts for cases that need a person.
- **Does not:** change a counter's status, cash balance or the operator's work.
- **Full specification:** [docs/closure-agent/AGENTS.md](docs/closure-agent/AGENTS.md).

### Zero UI Assistant (intent layer)
- **Purpose:** let a customer speak or type a request and reach the right screen, with the form filled.
- **Reads:** the request text. Speech is turned into text in the browser before it reaches the server.
- **Returns:** an intent (for example `WITHDRAW`, `FIND_CSP`, `CHECK_STATUS`) and slots (amount, name, account number).
- **Acts in the browser only:** opens an existing screen and fills fields. It never submits.
- **Stops when:** the intent is unknown (it explains its options and stays open), the kiosk is closed, the customer is not signed in, or no kiosk has been chosen yet (it asks the customer to pick one, then continues).
- **Source:** `server/zero_ui.js` (rules and optional classifier) and `server/public/zero-ui.js` (screens and speech).

### Supporting modules that also make decisions
- **Orchestrator** (`orchestrator.js`): routes a message to an agent by intent and records each step.
- **Advisor** (`advisor.js`): estimates how long a request will take from past results, and marks it late against the service limit.
- **Form assist** (`form_assist.js`): checks slips as the customer types, and offers autofill from the customer's own history. It shows suggestions and does not apply them silently.

## Boundaries that apply to every agent

- Nothing is sent to an outside AI service unless its key is set. When it is, account numbers are masked first.
- Every customer lookup uses the signed-in customer's verified mobile number. No agent reads another customer's record.
- An agent that fails returns the failure. It does not fall back to an invented answer.
- Each agent's rule path must work with no AI key, so the platform still runs.

## Measures

These are the measures to track once the prototype is in use. They are not yet recorded automatically.

| Agent | Measure |
|---|---|
| Locator | Share of recommended CSPs that were open and within the radius at the time asked |
| Cash Availability | Share of "outdated" or "low" warnings that were correct when the customer arrived |
| Service Request | Share of requests the operator verified without contacting the customer |
| Feedback | Share of HIGH and CRITICAL items reviewed within one working day |
| Availability Management | Share of closures that carry a reason |
| Customer Assistance | Share of answers that match current bank rules (checked by hand) |
| Closure Worker | Share of affected customers who made a choice, and the time taken |
| Zero UI | Share of requests that reached the intended screen |
