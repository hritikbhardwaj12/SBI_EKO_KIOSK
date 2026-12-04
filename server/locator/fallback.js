// FallbackHandler: centralizes graceful degradation when GPS, areas, schedules,
// database, AI models, or iteration budgets encounter unexpected situations.

const { fmtClock } = require('./status');

function handleNoLocation(intent) {
  if (intent.area) {
    return {
      needLocation: true,
      recommended: null,
      results: [],
      text: `I could not find "${intent.area}" in our CSP list. Try a 6-digit PIN code, a locality or a landmark, or allow location access.`
    };
  }
  return {
    needLocation: true,
    recommended: null,
    results: [],
    text: 'To find CSPs near you, allow location access, or type a 6-digit PIN code, locality or landmark.'
  };
}

function handleNoResults(ctx) {
  const widened = ctx.expansions.length ? ` (searched up to ${ctx.radiusKm} km)` : '';
  return {
    needLocation: false,
    recommended: null,
    results: [],
    text: `No CSP found within ${ctx.radiusKm} km${widened}. Try another PIN code, locality or landmark.`
  };
}

function handleDatabaseError(ctx) {
  return {
    needLocation: false,
    recommended: null,
    results: [],
    text: 'The CSP directory is temporarily unavailable right now. Please try again in a moment, or contact Eko customer support if urgent.'
  };
}

function handleAmbiguousTimeClarification(intent, nowParts) {
  return {
    needClarification: true,
    clarificationPrompt: `It is already ${fmtClock(nowParts.minutes)} today. Would you like CSPs open after ${fmtClock(intent.atMinutes)} today (if any) or tomorrow (${intent.targetDayName || 'next day'})?`
  };
}

module.exports = {
  handleNoLocation,
  handleNoResults,
  handleDatabaseError,
  handleAmbiguousTimeClarification
};
