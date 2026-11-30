# SBI - Eko Kiosk AI Management Platform

An intelligent multi-agent platform designed to streamline banking kiosk operations, reduce Customer Service Point (CSP) operator workload, and assist customers with transparent cash availability, location discovery, and preliminary service intake.

## Key Features

1. **Central AI Orchestrator**:
   - Intent identification and task distribution.
   - Multi-agent coordination pipeline.
   - Fallback and human-in-the-loop escalation.
   - Compliance audit logging.

2. **Six Specialized AI Agents**:
   - **Agent 1: CSP Locator Agent**: Discovers nearby kiosks and checks live operational status.
   - **Agent 2: Cash Availability Agent**: Evaluates indicative cash telemetry and freshness.
   - **Agent 3: Service Request Agent**: Structures preliminary KYC and service requests for operators.
   - **Agent 4: Customer Feedback Agent**: Categorizes complaints and flags critical issues to Area Managers.
   - **Agent 5: CSP Availability Management Agent**: Handles open/closed status, network downtime, and reminders.
   - **Agent 6: Customer Assistance Agent**: Answers banking FAQs, PMJDY rules, and document requirements.

3. **Dual User Interfaces**:
   - **Customer Portal**: Interactive AI chat, nearby kiosk directory, and online service intake.
   - **CSP Operator Dashboard**: Live status toggling, cash telemetry sync, and request verification queue.
   - **Orchestrator Inspector**: Real-time audit logs and pipeline visualization.

## Quick Start (Interactive Prototype)

You can immediately open and test the full interactive application:
1. Open `server/public/customer.html` in your browser.
2. Toggle between **Customer Portal**, **CSP Operator Dashboard**, and **6 AI Agents & Orchestrator**.
3. Try sample prompts like *"I want to withdraw 10,000 rupees. Find nearby CSP"* to see the orchestrator in action.
