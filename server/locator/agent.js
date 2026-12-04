// CspLocatorAgent: public entry point wrapping AgentOrchestrator, IntentParser,
// AgentPlanner, OperatingHoursService, ToolRegistry, and AgentMemoryService.

const { TOOLS, MAX_STEPS: TOOLS_MAX, cspStatus: _unused } = require('./tools');
const { cspStatus } = require('./status');
const { sessions } = require('./memory');
const { parseIntent } = require('./intent');
const { planNext, MAX_STEPS } = require('./planner');
const { handleMessage, compose, toPublic } = require('./orchestrator');

module.exports = {
  handleMessage,
  ruleIntent: parseIntent,
  parseIntent,
  planNext,
  compose,
  toPublic,
  cspStatus,
  TOOLS,
  MAX_STEPS: MAX_STEPS || TOOLS_MAX,
  sessions
};
