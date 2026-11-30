const http = require('http');
const url = require('url');
const fs = require('fs');
const path = require('path');
const { getDb, saveDb } = require('./db');
const { orchestrator } = require('./orchestrator');
const crypto = require('crypto');
const otpSvc = require('./sms_otp');
const {
  cspLocatorAgent,
  cashAvailabilityAgent,
  serviceRequestAgent,
  customerFeedbackAgent,
  FEEDBACK_TOPICS,
  cspAvailabilityManagementAgent,
  customerAssistanceAgent
} = require('./agents');

const PORT = 5000;

// ---------- Customer feedback validation ----------
const isStars = v => Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 5;
function validateFeedback(body) {
  const db = getDb();
  if (!body.cspId || !db.csps.some(c => c.id === body.cspId)) return 'Please choose a valid CSP.';
  if (!isStars(body.serviceRating)) return 'Service rating must be between 1 and 5 stars.';
  if (!isStars(body.behaviourRating)) return 'Operator behaviour rating must be between 1 and 5 stars.';
  if (body.topic && !FEEDBACK_TOPICS.includes(body.topic)) return 'Unknown feedback topic.';
  if (String(body.comment || '').length > 500) return 'Comment must be 500 characters or fewer.';
  return null;
}

// ---------- CSP dashboard helpers ----------
// India-time calendar date, YYYY-MM-DD
const istDate = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const amtOf = r => Number((r.details && (r.details.total || r.details.amount)) || 0);

// Opening float the operator entered for today (India date), or null if not entered yet today
function floatToday(csp) {
  const f = csp.openingFloat;
  return f && f.date === istDate(Date.now()) ? Number(f.amount) : null;
}

// Cash available today = today's opening float + today's completed deposits - today's completed withdrawals
function cashOf(db, csp) {
  const today = istDate(Date.now());
  const done = db.serviceRequests.filter(r =>
    r.targetCspId === csp.id && r.status === 'COMPLETED' && istDate(r.createdAt) === today);
  const sum = re => done.filter(r => re.test(r.serviceType || '')).reduce((s, r) => s + amtOf(r), 0);
  const deposits = sum(/^cash deposit/i);
  const withdrawals = sum(/^cash withdrawal/i);
  const float = floatToday(csp);
  const opening = float != null ? float : 0;
  return { opening, deposits, withdrawals, floatSet: float != null, cashAvailable: opening + deposits - withdrawals };
}

// CSP as customers see it: cash figure filled in, and closed today if it is on the holiday list
function effectiveCsp(db, c) {
  const out = Object.assign({}, c, { cashAvailable: cashOf(db, c).cashAvailable });
  if ((c.holidays || []).includes(istDate(Date.now()))) {
    out.status = 'CLOSED';
    out.statusReason = 'Closed for holiday today';
  }
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Transactions grouped by day (last 14), week (last 8, Monday start) or month (last 12)
function buckets(reqs, period) {
  const now = Date.now(), DAY = 86400000;
  const keyOf = t => {
    if (period === 'year') return istDate(t).slice(0, 7);
    const k = istDate(t);
    if (period === 'day') return k;
    const [y, m, d] = k.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
    return dt.toISOString().slice(0, 10);
  };
  const n = period === 'day' ? 14 : period === 'week' ? 8 : 12;
  const step = period === 'day' ? DAY : 7 * DAY;
  const keys = [];
  for (let i = n - 1; i >= 0; i--) {
    let k;
    if (period === 'year') {
      const dt = new Date(now); dt.setUTCDate(1); dt.setUTCMonth(dt.getUTCMonth() - i);
      k = istDate(dt).slice(0, 7);
    } else k = keyOf(now - i * step);
    if (!keys.includes(k)) keys.push(k);
  }
  const map = {};
  keys.forEach(k => { map[k] = { key: k, label: labelOf(k, period), count: 0, amount: 0 }; });
  reqs.filter(r => r.status !== 'REJECTED').forEach(r => {
    const b = map[keyOf(new Date(r.createdAt))];
    if (b) { b.count++; b.amount += amtOf(r); }
  });
  return keys.map(k => map[k]);
}
function labelOf(k, period) {
  if (period === 'year') return MONTHS[+k.slice(5, 7) - 1] + " '" + k.slice(2, 4);
  return k.slice(8) + '/' + k.slice(5, 7);
}

function buildSummary(db, csp) {
  const reqs = db.serviceRequests.filter(r => r.targetCspId === csp.id);
  const today = istDate(Date.now());
  return {
    csp: effectiveCsp(db, csp),
    cash: cashOf(db, csp),
    floatToday: floatToday(csp),
    todayCount: reqs.filter(r => istDate(r.createdAt) === today && r.status !== 'REJECTED').length,
    pendingCount: reqs.filter(r => r.status === 'PENDING_OPERATOR_VERIFICATION').length,
    buckets: { day: buckets(reqs, 'day'), week: buckets(reqs, 'week'), year: buckets(reqs, 'year') }
  };
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function sendJson(res, statusCode, data) {
  setCorsHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;
  const query = parsedUrl.query;

  try {
    // 0. Mobile OTP login
    if (req.method === 'GET' && pathname === '/api/auth/config') {
      return sendJson(res, 200, { otpMode: otpSvc.MODE });
    }
    if (req.method === 'POST' && pathname === '/api/auth/otp/send') {
      const body = await parseJsonBody(req);
      const r = await otpSvc.requestOtp(String(body.mobile || '').replace(/\D/g, '').slice(-10));
      if (!r.ok) return sendJson(res, r.status, { error: r.error });
      return sendJson(res, 200, { sent: true, devOtp: r.devOtp });
    }
    if (req.method === 'POST' && pathname === '/api/auth/otp/verify') {
      const body = await parseJsonBody(req);
      const mobile = String(body.mobile || '').replace(/\D/g, '').slice(-10);
      const r = otpSvc.checkOtp(mobile, body.otp);
      if (!r.ok) return sendJson(res, 401, { error: r.error });
      const db = getDb();
      db.sessions = db.sessions || [];
      const token = crypto.randomBytes(24).toString('hex');
      db.sessions.push({ token, mobile, userId: null, createdAt: new Date().toISOString() });
      saveDb(db);
      const existing = (db.users || []).find(u => u.mobile === mobile);
      return sendJson(res, 200, { token, mobile, user: null, returning: !!existing });
    }

    // 1. Health check
    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        status: "OK",
        platform: "SBI Eko Kiosk AI Management Platform",
        architecture: "6 AI Agents + Central Orchestrator",
        version: "1.0.0"
      });
    }

    // 2. Central AI Orchestrator Chat / Query Pipeline
    if (req.method === 'POST' && pathname === '/api/orchestrator/chat') {
      const body = await parseJsonBody(req);
      if (!body.message) {
        return sendJson(res, 400, { error: "Field 'message' is required." });
      }
      const result = await orchestrator.processUserMessage({
        message: body.message,
        userLocation: body.userLocation,
        context: body.context || {}
      });
      return sendJson(res, 200, result);
    }

    // 3. Agent 1: CSP Locator
    if (req.method === 'GET' && pathname === '/api/agents/csp-locator') {
      const result = await cspLocatorAgent.execute({
        query: query.query,
        serviceRequired: query.service,
        maxDistanceKm: query.maxDistance ? parseFloat(query.maxDistance) : 10
      });
      return sendJson(res, 200, result);
    }

    // 4. Agent 2: Cash Availability
    if (req.method === 'GET' && pathname === '/api/agents/cash-availability') {
      const ids = query.cspIds ? query.cspIds.split(',') : null;
      const targetAmount = query.amount ? parseInt(query.amount, 10) : 0;
      const result = await cashAvailabilityAgent.execute({
        cspIds: ids,
        targetAmount
      });
      return sendJson(res, 200, result);
    }

    // 5. Agent 3: Service Request Agent
    if (req.method === 'POST' && pathname === '/api/agents/service-request') {
      const body = await parseJsonBody(req);
      const bearer = (req.headers['authorization'] || '').replace('Bearer ', '');
      const sess = (getDb().sessions || []).find(x => x.token === bearer && x.mobile);
      if (!sess) return sendJson(res, 401, { error: 'Please verify your mobile number with OTP first.' });
      body.customerName = String(body.customerName || '').trim() || 'Customer';
      body.customerPhone = '+91 ' + sess.mobile.slice(0, 5) + ' ' + sess.mobile.slice(5);
      body.details = Object.assign({}, body.details, { mobileVerified: true, customerId: sess.mobile });
      const result = await serviceRequestAgent.execute(body);
      return sendJson(res, 200, result);
    }

    // 6. Agent 4: Customer Feedback Agent
    if (req.method === 'POST' && pathname === '/api/agents/feedback') {
      const body = await parseJsonBody(req);
      const problem = validateFeedback(body);
      if (problem) return sendJson(res, 400, { error: problem });
      body.customerName = String(body.customerName || '').trim().slice(0, 60) || 'Anonymous Customer';
      const result = await customerFeedbackAgent.execute(body);
      return sendJson(res, 200, result);
    }
    if (req.method === 'GET' && pathname === '/api/agents/feedback') {
      const result = await customerFeedbackAgent.execute({ cspId: query.cspId });
      return sendJson(res, 200, result);
    }

    // 7. Agent 5: CSP Availability Management Agent
    if (req.method === 'POST' && pathname === '/api/agents/csp-availability') {
      const body = await parseJsonBody(req);
      const result = await cspAvailabilityManagementAgent.execute(body);
      return sendJson(res, 200, result);
    }
    if (req.method === 'GET' && pathname === '/api/agents/csp-availability/audit') {
      const result = await cspAvailabilityManagementAgent.execute({});
      return sendJson(res, 200, result);
    }

    // 8. Agent 6: Customer Assistance Agent
    if (req.method === 'POST' && pathname === '/api/agents/customer-assistance') {
      const body = await parseJsonBody(req);
      const result = await customerAssistanceAgent.execute({ userMessage: body.message });
      return sendJson(res, 200, result);
    }

    // 9. CSP Database records
    if (req.method === 'GET' && pathname === '/api/csps') {
      const db = getDb();
      return sendJson(res, 200, db.csps.map(c => effectiveCsp(db, c)));
    }

    // 9-update. Direct CSP status & availability update
    const cspUpdateMatch = pathname.match(/^\/api\/csps\/([^\/]+)$/);
    if (req.method === 'PATCH' && cspUpdateMatch) {
      const cspId = cspUpdateMatch[1];
      const body = await parseJsonBody(req);
      const db = getDb();
      const csp = db.csps.find(c => c.id === cspId);
      if (!csp) return sendJson(res, 404, { error: 'CSP not found' });
      if (body.status) csp.status = body.status;
      if (body.statusReason !== undefined) csp.statusReason = body.statusReason;
      if (body.cashAvailable !== undefined) {
        csp.cashAvailable = body.cashAvailable;
        csp.cashLastUpdated = new Date().toISOString();
        csp.cashUpdatedMinsAgo = 0;
      }
      if (body.operatingHours) csp.operatingHours = body.operatingHours;
      if (body.issuesReported && Array.isArray(body.issuesReported)) {
        csp.issuesReported = body.issuesReported;
      }
      db.auditLogs = db.auditLogs || [];
      db.auditLogs.unshift({
        id: "AUDIT-" + Date.now(),
        agent: "CSP_OPERATOR_HUMAN",
        action: `CSP ${cspId} updated status to ${csp.status}`,
        timestamp: new Date().toISOString(),
        details: body
      });
      saveDb(db);
      return sendJson(res, 200, { message: 'CSP updated successfully', csp });
    }

    // 9a. Exact driving distances from Google (needs GOOGLE_MAPS_KEY env var; key stays on the server)
    if (req.method === 'GET' && pathname === '/api/distances') {
      const key = process.env.GOOGLE_MAPS_KEY;
      if (!key) return sendJson(res, 501, { error: 'GOOGLE_MAPS_KEY not set' });
      const lat = parseFloat(query.lat), lng = parseFloat(query.lng);
      if (isNaN(lat) || isNaN(lng)) return sendJson(res, 400, { error: 'lat and lng required' });
      const list = getDb().csps;
      const dest = list.map(c => c.coordinates.lat + ',' + c.coordinates.lng).join('|');
      const gUrl = 'https://maps.googleapis.com/maps/api/distancematrix/json?origins=' + lat + ',' + lng +
        '&destinations=' + encodeURIComponent(dest) + '&mode=driving&key=' + key;
      const g = await (await fetch(gUrl)).json();
      if (g.status !== 'OK') return sendJson(res, 502, { error: 'Google error: ' + g.status });
      const out = {};
      g.rows[0].elements.forEach((e, i) => { if (e.status === 'OK') out[list[i].id] = e.distance.value / 1000; });
      return sendJson(res, 200, out);
    }

    // 9c. CSP dashboard: summary numbers and charts (operator)
    const summaryMatch = pathname.match(/^\/api\/csp\/([^\/]+)\/summary$/);
    if (req.method === 'GET' && summaryMatch) {
      const db = getDb();
      const csp = db.csps.find(c => c.id === summaryMatch[1]);
      if (!csp) return sendJson(res, 404, { error: 'CSP not found' });
      const out = buildSummary(db, csp);
      saveDb(db);   // keeps cashAvailable on the CSP record up to date for the customer app
      return sendJson(res, 200, out);
    }

    // 9d. CSP availability: status, reason, holidays, issues (operator)
    const availMatch = pathname.match(/^\/api\/csp\/([^\/]+)\/availability$/);
    if (req.method === 'PATCH' && availMatch) {
      const body = await parseJsonBody(req);
      const db = getDb();
      const csp = db.csps.find(c => c.id === availMatch[1]);
      if (!csp) return sendJson(res, 404, { error: 'CSP not found' });
      if (body.status !== undefined) {
        if (!['OPEN', 'TEMPORARILY_UNAVAILABLE', 'CLOSED'].includes(body.status)) return sendJson(res, 400, { error: 'Invalid status' });
        csp.status = body.status;
      }
      if (body.statusReason !== undefined) csp.statusReason = String(body.statusReason || '').slice(0, 200) || null;
      if (Array.isArray(body.holidays)) csp.holidays = [...new Set(body.holidays.filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
      if (Array.isArray(body.issues)) csp.issuesReported = body.issues.map(s => String(s).slice(0, 200)).filter(Boolean).slice(0, 20);
      saveDb(db);
      return sendJson(res, 200, { message: 'Availability updated', csp: effectiveCsp(db, csp) });
    }

    // 9b. A customer's own history (customer ID = their verified mobile number)
    if (req.method === 'GET' && pathname === '/api/my-requests') {
      const bearerH = (req.headers['authorization'] || '').replace('Bearer ', '');
      const dbH = getDb();
      const sessH = (dbH.sessions || []).find(x => x.token === bearerH && x.mobile);
      if (!sessH) return sendJson(res, 401, { error: 'Please verify your mobile number with OTP first.' });
      const mine = dbH.serviceRequests.filter(r => r.details && r.details.customerId === sessH.mobile);
      return sendJson(res, 200, mine);
    }

    // 10. Service Requests List & Operator Approval
    if (req.method === 'GET' && pathname === '/api/service-requests') {
      const db = getDb();
      let requests = db.serviceRequests;
      if (query.cspId) {
        requests = requests.filter(r => r.targetCspId === query.cspId);
      }
      return sendJson(res, 200, requests);
    }

    const reqStatusMatch = pathname.match(/^\/api\/service-requests\/([^\/]+)\/status$/);
    if (req.method === 'PATCH' && reqStatusMatch) {
      const reqId = reqStatusMatch[1];
      const body = await parseJsonBody(req);
      const db = getDb();
      const reqItem = db.serviceRequests.find(r => r.id === reqId);
      if (!reqItem) return sendJson(res, 404, { error: "Request not found" });
      // No transaction can be handled until the operator has entered today's opening float
      const reqCsp = db.csps.find(c => c.id === reqItem.targetCspId);
      if (!reqCsp || floatToday(reqCsp) == null) {
        return sendJson(res, 409, { error: "Enter today's opening float before handling transactions." });
      }

      if (body.status) reqItem.status = body.status;
      if (body.operatorNotes) reqItem.operatorNotes = body.operatorNotes;
      reqItem.auditTrail.push({
        time: new Date().toISOString(),
        action: `Status marked ${body.status} by Human Operator`,
        actor: "CSP_OPERATOR_HUMAN"
      });
      saveDb(db);
      return sendJson(res, 200, { message: "Updated successfully", request: reqItem });
    }

    // 10b. Operator enters today's opening float (required before any transaction)
    const floatMatch = pathname.match(/^\/api\/csp\/([^\/]+)\/opening-float$/);
    if (req.method === 'POST' && floatMatch) {
      const body = await parseJsonBody(req);
      const db = getDb();
      const csp = db.csps.find(c => c.id === floatMatch[1]);
      if (!csp) return sendJson(res, 404, { error: 'CSP not found' });
      const amount = Number(body.amount);
      if (body.amount === '' || body.amount === null || body.amount === undefined || !Number.isFinite(amount) || amount < 0 || amount > 10000000) {
        return sendJson(res, 400, { error: 'Enter an opening float between 0 and 1,00,00,000.' });
      }
      const today = istDate(Date.now());
      csp.openingFloat = { amount: Math.round(amount), date: today, setAt: new Date().toISOString() };
      db.auditLogs = db.auditLogs || [];
      db.auditLogs.unshift({
        id: "AUDIT-" + Date.now(),
        agent: "CSP_OPERATOR_HUMAN",
        action: `CSP ${csp.id} set opening float to ₹${csp.openingFloat.amount} for ${today}`,
        timestamp: new Date().toISOString(),
        details: { amount: csp.openingFloat.amount, date: today }
      });
      saveDb(db);
      return sendJson(res, 200, { message: 'Opening float saved', floatToday: csp.openingFloat.amount, summary: buildSummary(db, csp) });
    }

    // 11. Feedback list
    if (req.method === 'GET' && pathname === '/api/feedback') {
      const db = getDb();
      let list = db.feedbackList;
      if (query.cspId) list = list.filter(f => f.cspId === query.cspId);
      return sendJson(res, 200, list);
    }

    // 12. Audit Logs
    if (req.method === 'GET' && pathname === '/api/audit-logs') {
      const db = getDb();
      return sendJson(res, 200, db.auditLogs);
    }

    // 13. Operator Broadcast Notifications for Customers
    if (req.method === 'GET' && pathname === '/api/notifications') {
      const db = getDb();
      db.notifications = db.notifications || [
        {
          id: "NOTIF-1",
          title: "Server & CBS Connectivity Active",
          message: "All SBI CBS servers and AePS services are operating normally across all DLF and Sector 24 kiosks.",
          sender: "SBI Eko Central Helpdesk",
          type: "INFO",
          time: new Date().toISOString()
        }
      ];
      return sendJson(res, 200, db.notifications);
    }

    if (req.method === 'POST' && pathname === '/api/notifications') {
      const body = await parseJsonBody(req);
      if (!body.message) return sendJson(res, 400, { error: "Field 'message' is required." });
      const db = getDb();
      db.notifications = db.notifications || [];
      const newNotif = {
        id: "NOTIF-" + Date.now(),
        title: body.title || "Message from Operator",
        message: body.message,
        sender: body.sender || (body.cspName ? `Operator (${body.cspName})` : "CSP Operator"),
        type: body.type || "INFO",
        time: new Date().toISOString()
      };
      db.notifications.unshift(newNotif);
      saveDb(db);
      return sendJson(res, 201, { message: "Notification broadcasted successfully", notification: newNotif });
    }

    // Serve static files from public/ or root if needed
    const publicDir = path.join(__dirname, 'public');
    let filePath = path.join(publicDir, pathname === '/' ? 'customer.html' : pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath);
      const contentType = ext === '.html' ? 'text/html' :
                          ext === '.js' ? 'application/javascript' :
                          ext === '.css' ? 'text/css' :
                          ext === '.json' ? 'application/json' : 'text/plain';
      res.writeHead(200, { 'Content-Type': contentType });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    sendJson(res, 404, { error: `Endpoint ${pathname} not found` });
  } catch (error) {
    console.error("HTTP error:", error);
    sendJson(res, 500, { error: error.message });
  }
});

server.listen(PORT, () => {
  console.log(`SBI Eko Kiosk AI Platform Server listening on http://localhost:${PORT}`);
});
