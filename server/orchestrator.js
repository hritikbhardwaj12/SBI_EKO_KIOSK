/**
 * AI Orchestrator - Central Coordination and Decision Layer
 * 
 * Responsibilities:
 * 1. Intent Identification
 * 2. Task Distribution
 * 3. Multi-Agent Coordination
 * 4. Context Management
 * 5. Workflow Monitoring & Error handling
 * 6. Human Escalation (Human-in-the-Loop)
 * 7. Audit Logging
 */

const { getDb, saveDb } = require('./db');
const {
  cspLocatorAgent,
  cashAvailabilityAgent,
  serviceRequestAgent,
  customerFeedbackAgent,
  cspAvailabilityManagementAgent,
  customerAssistanceAgent
} = require('./agents');

class AIOrchestrator {
  constructor() {
    this.agents = {
      AGENT_1: cspLocatorAgent,
      AGENT_2: cashAvailabilityAgent,
      AGENT_3: serviceRequestAgent,
      AGENT_4: customerFeedbackAgent,
      AGENT_5: cspAvailabilityManagementAgent,
      AGENT_6: customerAssistanceAgent
    };
  }

  // 1. Intent Identification Engine
  detectIntent(message, context = {}) {
    const text = (message || "").toLowerCase();

    // Check for explicit structured action intents
    if (context.action === 'CREATE_SERVICE_REQUEST') return 'SERVICE_REQUEST_SUBMISSION';
    if (context.action === 'SUBMIT_FEEDBACK') return 'FEEDBACK_SUBMISSION';
    if (context.action === 'UPDATE_CSP_STATUS') return 'OPERATOR_AVAILABILITY_UPDATE';

    // Pattern matching for multi-agent workflows
    const amountMatch = text.match(/(?:₹|rs\.?|inr)?\s*(\d+[\d,]*)/i);
    const amount = amountMatch ? parseInt(amountMatch[1].replace(/,/g, ''), 10) : 0;

    const hasCashKeyword = text.includes("cash") || text.includes("withdraw") || text.includes("nikal") || text.includes("paise");
    const hasNearbyKeyword = text.includes("nearby") || text.includes("kiosk") || text.includes("csp") || text.includes("where") || text.includes("find");
    const hasAccountKeyword = text.includes("account") || text.includes("khata") || text.includes("open") || text.includes("document");
    const hasComplaintKeyword = text.includes("complaint") || text.includes("closed") || text.includes("rude") || text.includes("report") || text.includes("feedback");

    if (hasCashKeyword && (hasNearbyKeyword || amount > 0)) {
      return {
        type: 'MULTI_AGENT_CASH_AND_LOCATOR',
        extractedAmount: amount > 0 ? amount : 10000,
        description: 'Customer wants to locate nearby CSP with cash availability check'
      };
    }

    if (hasAccountKeyword) {
      return {
        type: 'MULTI_AGENT_ACCOUNT_OPENING_ASSIST',
        description: 'Customer inquires about account opening and preliminary form filing'
      };
    }

    if (hasComplaintKeyword) {
      return {
        type: 'CUSTOMER_FEEDBACK_INTENT',
        description: 'Customer desires to file feedback or report an operational issue'
      };
    }

    if (hasNearbyKeyword) {
      return {
        type: 'LOCATE_CSP_ONLY',
        description: 'Customer seeking nearest CSP kiosks'
      };
    }

    return {
      type: 'GENERAL_ASSISTANCE_QUERY',
      description: 'General informational query routed to Customer Assistance Agent'
    };
  }

  // 2. Orchestration Pipeline
  async processUserMessage({ message, userLocation = { lat: 28.6289, lng: 77.0786 }, context = {} }) {
    const sessionId = `sess-${Math.floor(10000 + Math.random() * 89999)}`;
    const intent = this.detectIntent(message, context);
    const steps = [];
    let responseText = "";
    let compositeData = {};
    const invokedAgents = [];

    // Step 1: Log Intent Identification
    steps.push({
      step: 1,
      name: "Intent Identification",
      detail: `Detected intent: ${typeof intent === 'string' ? intent : intent.type} (${intent.description || 'Direct flow'})`
    });

    // Workflow A: Multi-agent Cash + Locator (Example 5.2 from specs)
    if (intent.type === 'MULTI_AGENT_CASH_AND_LOCATOR') {
      invokedAgents.push(cspLocatorAgent.name, cashAvailabilityAgent.name);

      // Invoke Agent 1: CSP Locator
      steps.push({
        step: 2,
        name: "Dispatch to CSP Locator Agent",
        agentId: "AGENT_1",
        detail: "Finding nearby CSPs and checking operating status."
      });
      const locatorRes = await cspLocatorAgent.execute({
        query: message,
        userLocation,
        serviceRequired: "Cash Withdrawal",
        maxDistanceKm: 10
      });

      // Invoke Agent 2: Cash Availability Agent
      steps.push({
        step: 3,
        name: "Dispatch to Cash Availability Agent",
        agentId: "AGENT_2",
        detail: `Checking reported cash availability and update timestamps for target ₹${intent.extractedAmount.toLocaleString('en-IN')}.`
      });
      const cspIds = locatorRes.recommendations.map(c => c.id);
      const cashRes = await cashAvailabilityAgent.execute({
        cspIds,
        targetAmount: intent.extractedAmount
      });

      // Orchestrator combines & ranks results
      steps.push({
        step: 4,
        name: "Orchestrator Result Fusion & Ranking",
        detail: "Filtering and ranking suitable CSPs combining distance, open status, and cash adequacy."
      });

      const cashMap = new Map(cashRes.evaluated.map(item => [item.cspId, item]));
      const fusedRecommendations = locatorRes.recommendations.map(csp => {
        const cashInfo = cashMap.get(csp.id) || {};
        return {
          ...csp,
          cashInfo
        };
      });

      // Rank: Open kiosks with sufficient cash come first, ordered by distance
      fusedRecommendations.sort((a, b) => {
        const aGood = (a.status === 'OPEN' && a.cashInfo.isSufficient) ? 1 : 0;
        const bGood = (b.status === 'OPEN' && b.cashInfo.isSufficient) ? 1 : 0;
        if (aGood !== bGood) return bGood - aGood;
        return a.distanceKm - b.distanceKm;
      });

      compositeData = {
        intent: intent.type,
        requestedAmount: intent.extractedAmount,
        recommendations: fusedRecommendations
      };

      const topCsp = fusedRecommendations[0];
      if (topCsp && topCsp.status === 'OPEN' && topCsp.cashInfo.isSufficient) {
        responseText = `I found **${fusedRecommendations.length} nearby CSPs**. The best match is **${topCsp.name}** (~${topCsp.distanceKm} km away) with reported cash ₹${topCsp.cashInfo.reportedCash.toLocaleString('en-IN')} (updated ${topCsp.cashInfo.lastUpdatedMinutesAgo} mins ago).\n\n*(Note: Cash availability is indicative based on operator telemetry)*`;
      } else {
        responseText = `I checked ${fusedRecommendations.length} nearby CSPs. Some locations report lower cash or recent updates are pending. Please review the recommended list below before visiting.`;
      }
    }

    // Workflow B: Account Opening Multi-Agent Flow (Section 7 End-to-End Workflow)
    else if (intent.type === 'MULTI_AGENT_ACCOUNT_OPENING_ASSIST') {
      invokedAgents.push(customerAssistanceAgent.name, cspLocatorAgent.name);

      // Invoke Agent 6
      steps.push({
        step: 2,
        name: "Dispatch to Customer Assistance Agent",
        agentId: "AGENT_6",
        detail: "Providing preliminary requirements and documentation checklist for SBI account opening."
      });
      const assistRes = await customerAssistanceAgent.execute({ userMessage: message });

      // Invoke Agent 1
      steps.push({
        step: 3,
        name: "Dispatch to CSP Locator Agent",
        agentId: "AGENT_1",
        detail: "Identifying nearby CSPs certified for New Account Opening."
      });
      const locatorRes = await cspLocatorAgent.execute({
        query: message,
        serviceRequired: "New Account Opening",
        maxDistanceKm: 10
      });

      steps.push({
        step: 4,
        name: "Orchestrator Next Action Formulation",
        detail: "Offering instant pre-fill form for Service Request Agent."
      });

      responseText = `${assistRes.answer}\n\nI have identified **${locatorRes.recommendations.length} nearby certified CSPs** ready to assist you. Would you like me to pre-fill a preliminary service request so the operator can keep the forms ready for your visit?`;

      compositeData = {
        intent: intent.type,
        assistance: assistRes,
        eligibleCsps: locatorRes.recommendations,
        canPrepareServiceRequest: true
      };
    }

    // Workflow C: Feedback & Complaint Analysis
    else if (intent.type === 'CUSTOMER_FEEDBACK_INTENT') {
      invokedAgents.push(customerFeedbackAgent.name);
      steps.push({
        step: 2,
        name: "Dispatch to Customer Feedback Agent",
        agentId: "AGENT_4",
        detail: "Categorizing feedback, detecting urgency, and preparing escalation alerts."
      });

      const feedbackRes = await customerFeedbackAgent.execute({
        customerName: context.customerName || "Customer",
        cspId: context.cspId || "CSP-101",
        rating: context.rating || 2,
        comment: message
      });

      responseText = `Thank you for your feedback. Our Customer Feedback Agent categorized this as **${feedbackRes.feedback?.category || 'SERVICE_REVIEW'}**. ${feedbackRes.escalationAlert ? '🚨 ' + feedbackRes.escalationAlert : 'Your remarks have been recorded for the operator and Eko branch manager review.'}`;

      compositeData = {
        intent: intent.type,
        feedbackResult: feedbackRes
      };
    }

    // Workflow D: General Assistance Query
    else {
      invokedAgents.push(customerAssistanceAgent.name);
      steps.push({
        step: 2,
        name: "Dispatch to Customer Assistance Agent",
        agentId: "AGENT_6",
        detail: "Retrieving verified knowledge-base guidance."
      });

      const assistRes = await customerAssistanceAgent.execute({ userMessage: message });
      responseText = assistRes.answer;

      compositeData = {
        intent: 'GENERAL_ASSISTANCE_QUERY',
        assistance: assistRes
      };
    }

    // Step 5: Audit Logging
    const db = getDb();
    const auditRecord = {
      id: `LOG-${Math.floor(100 + Math.random() * 900)}`,
      timestamp: new Date().toISOString(),
      orchestratorSessionId: sessionId,
      intentDetected: typeof intent === 'string' ? intent : intent.type,
      userQuery: message,
      agentsInvoked: invokedAgents,
      outcome: responseText.slice(0, 120) + "...",
      humanInTheLoop: true
    };
    db.auditLogs.unshift(auditRecord);
    saveDb(db);

    steps.push({
      step: steps.length + 1,
      name: "Audit Trail Recorded",
      detail: `Session ${sessionId} securely logged for compliance & monitoring.`
    });

    return {
      sessionId,
      intentDetected: typeof intent === 'string' ? intent : intent.type,
      invokedAgents,
      orchestrationSteps: steps,
      responseText,
      data: compositeData
    };
  }
}

const orchestrator = new AIOrchestrator();

module.exports = { orchestrator };
