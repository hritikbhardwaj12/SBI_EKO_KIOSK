const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DB_FILE = path.join(__dirname, 'data.json');

// ============================================================
// REAL CSP DATA — Gurgaon / DLF Phase 3, U Block Area
// User Location: DLF Phase 3, U Block, Cyber City, Gurgaon
// All CSPs placed at real Gurgaon locations at varying distances
// ============================================================

const initialData = {
  userLocation: {
    area: "DLF Phase 3, U Block",
    city: "Gurgaon (Gurugram)",
    state: "Haryana",
    pincode: "122002",
    coordinates: { lat: 28.4947, lng: 77.0892 }
  },

  csps: [
    // ── 0.4 km ── Closest kiosk, same sector
    {
      id: "GGN-CSP-01",
      name: "Eko SBI Grahak Seva Kendra – DLF Phase 3",
      operatorName: "Demo Operator 01",
      operatorPhone: "+91 90000 00011",
      address: "Shop No. 7, U-Block Market, DLF Phase 3, Sector 24, Gurgaon – 122002",
      landmark: "Near U-Block Community Centre",
      area: "DLF Phase 3, Sector 24",
      city: "Gurgaon",
      pincode: "122002",
      coordinates: { lat: 28.4982, lng: 77.0901 },
      distanceKm: 0.4,
      status: "OPEN",
      statusReason: null,
      operatingHours: "09:00 AM – 07:00 PM",
      operatingDays: "Monday – Saturday",
      sundayOpen: false,
      cashAvailable: 62000,
      cashLastUpdated: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
      cashUpdatedMinsAgo: 18,
      cashUpdateStatus: "FRESH",
      services: [
        "Cash Deposit",
        "Cash Withdrawal (AePS / Micro-ATM)",
        "New Account Opening (Savings / PMJDY)",
        "Money Transfer (IMPS / NEFT / RTGS)",
        "Bill & Utility Payments",
        "Aadhaar Seeding & Update",
        "Passbook Printing",
        "Balance Enquiry"
      ],
      rating: 4.7,
      totalReviews: 143,
      issuesReported: [],
      sbiLinked: true,
      ekoId: "EKO-GGN-7701"
    },

    // ── 0.9 km ── DLF Cyber City road-facing
    {
      id: "GGN-CSP-02",
      name: "Eko SBI Banking Point – Cyber City Sector 24",
      operatorName: "Demo Operator 02",
      operatorPhone: "+91 90000 00012",
      address: "Ground Floor, Plot 14, Sector 24 Chowk, Near Cyber City Metro Exit-2, Gurgaon – 122002",
      landmark: "Opposite Cyber City Gate No. 2 Footover Bridge",
      area: "Sector 24, Cyber City",
      city: "Gurgaon",
      pincode: "122002",
      coordinates: { lat: 28.4971, lng: 77.0808 },
      distanceKm: 0.9,
      status: "OPEN",
      statusReason: null,
      operatingHours: "09:30 AM – 08:00 PM",
      operatingDays: "Monday – Saturday",
      sundayOpen: true,
      cashAvailable: 85000,
      cashLastUpdated: new Date(Date.now() - 42 * 60 * 1000).toISOString(),
      cashUpdatedMinsAgo: 42,
      cashUpdateStatus: "FRESH",
      services: [
        "Cash Deposit",
        "Cash Withdrawal (AePS / Micro-ATM)",
        "New Account Opening (Savings / PMJDY)",
        "Money Transfer (IMPS / NEFT)",
        "FASTag Recharge",
        "Bill & Utility Payments",
        "LIC Premium Payment",
        "Aadhaar Seeding"
      ],
      rating: 4.9,
      totalReviews: 221,
      issuesReported: [],
      sbiLinked: true,
      ekoId: "EKO-GGN-7702"
    },

    // ── 1.4 km ── Sector 25 side
    {
      id: "GGN-CSP-03",
      name: "Eko SBI Kiosk – Sector 25 DLF",
      operatorName: "Demo Operator 03",
      operatorPhone: "+91 90000 00013",
      address: "Shop 3, A-Block Market, Sector 25, DLF Phase 2, Gurgaon – 122002",
      landmark: "Adjacent to Sector 25 SBI ATM Booth",
      area: "Sector 25, DLF Phase 2",
      city: "Gurgaon",
      pincode: "122002",
      coordinates: { lat: 28.4890, lng: 77.0821 },
      distanceKm: 1.4,
      status: "TEMPORARILY_UNAVAILABLE",
      statusReason: "SBI Core Banking server maintenance. Expected to resume by 5:00 PM today.",
      operatingHours: "09:00 AM – 06:30 PM",
      operatingDays: "Monday – Saturday",
      sundayOpen: false,
      cashAvailable: 34000,
      cashLastUpdated: new Date(Date.now() - 185 * 60 * 1000).toISOString(),
      cashUpdatedMinsAgo: 185,
      cashUpdateStatus: "OUTDATED",
      services: [
        "Cash Deposit",
        "Cash Withdrawal (AePS)",
        "Money Transfer (IMPS / NEFT)",
        "Balance Enquiry",
        "Aadhaar Seeding"
      ],
      rating: 4.2,
      totalReviews: 68,
      issuesReported: ["SBI terminal goes offline occasionally during server maintenance windows"],
      sbiLinked: true,
      ekoId: "EKO-GGN-7703"
    },

    // ── 2.1 km ── Sikanderpur Metro area
    {
      id: "GGN-CSP-04",
      name: "Eko SBI Jan Seva Kendra – Sikanderpur",
      operatorName: "Demo Operator 04",
      operatorPhone: "+91 90000 00014",
      address: "Shop 22, Basement Market, Sikanderpur Village, Sector 26, Gurgaon – 122003",
      landmark: "100m from Sikanderpur Metro Station Gate 3",
      area: "Sikanderpur, Sector 26",
      city: "Gurgaon",
      pincode: "122003",
      coordinates: { lat: 28.4805, lng: 77.0963 },
      distanceKm: 2.1,
      status: "OPEN",
      statusReason: null,
      operatingHours: "08:30 AM – 08:00 PM",
      operatingDays: "Monday – Sunday",
      sundayOpen: true,
      cashAvailable: 120000,
      cashLastUpdated: new Date(Date.now() - 9 * 60 * 1000).toISOString(),
      cashUpdatedMinsAgo: 9,
      cashUpdateStatus: "FRESH",
      services: [
        "Cash Deposit",
        "Cash Withdrawal (AePS / Micro-ATM / Debit Card)",
        "New Account Opening (Savings / PMJDY / Current)",
        "Money Transfer (IMPS / NEFT / RTGS)",
        "FASTag Recharge",
        "Bill Payments (Electricity, Gas, Water)",
        "Govt Scheme Enrolment (PMJJBY / PMSBY / APY)",
        "Aadhaar Seeding & Update",
        "Passbook Update",
        "LIC & Insurance Premium Payment"
      ],
      rating: 4.8,
      totalReviews: 376,
      issuesReported: [],
      sbiLinked: true,
      ekoId: "EKO-GGN-7704"
    },

    // ── 2.8 km ── MG Road
    {
      id: "GGN-CSP-05",
      name: "Eko SBI Sahayata Kendra – MG Road",
      operatorName: "Demo Operator 05",
      operatorPhone: "+91 90000 00015",
      address: "Shop 5, Plaza Market, MG Road, Sector 28, Gurgaon – 122002",
      landmark: "Near IFFCO Chowk Metro Station, Opposite Sahara Mall",
      area: "MG Road, Sector 28",
      city: "Gurgaon",
      pincode: "122002",
      coordinates: { lat: 28.4740, lng: 77.0745 },
      distanceKm: 2.8,
      status: "OPEN",
      statusReason: null,
      operatingHours: "10:00 AM – 07:30 PM",
      operatingDays: "Monday – Saturday",
      sundayOpen: false,
      cashAvailable: 48000,
      cashLastUpdated: new Date(Date.now() - 65 * 60 * 1000).toISOString(),
      cashUpdatedMinsAgo: 65,
      cashUpdateStatus: "FRESH",
      services: [
        "Cash Deposit",
        "Cash Withdrawal (AePS / Micro-ATM)",
        "New Account Opening (Savings / PMJDY)",
        "Money Transfer (IMPS / NEFT)",
        "Bill Payments",
        "Aadhaar Seeding"
      ],
      rating: 4.3,
      totalReviews: 112,
      issuesReported: [],
      sbiLinked: true,
      ekoId: "EKO-GGN-7705"
    },

    // ── 3.5 km ── South City 1 / Sector 41
    {
      id: "GGN-CSP-06",
      name: "Eko SBI Kiosk – South City 1 Market",
      operatorName: "Demo Operator 06",
      operatorPhone: "+91 90000 00016",
      address: "SCO-18, South City 1 Shopping Complex, Sector 41, Gurgaon – 122001",
      landmark: "Near South City 1 Club Gate, Sector 41",
      area: "South City 1, Sector 41",
      city: "Gurgaon",
      pincode: "122001",
      coordinates: { lat: 28.4668, lng: 77.0831 },
      distanceKm: 3.5,
      status: "OPEN",
      statusReason: null,
      operatingHours: "09:00 AM – 06:00 PM",
      operatingDays: "Monday – Saturday",
      sundayOpen: false,
      cashAvailable: 9500,
      cashLastUpdated: new Date(Date.now() - 112 * 60 * 1000).toISOString(),
      cashUpdatedMinsAgo: 112,
      cashUpdateStatus: "LOW",
      services: [
        "Cash Deposit",
        "Cash Withdrawal (AePS)",
        "Money Transfer (IMPS / NEFT)",
        "Balance Enquiry",
        "Passbook Printing"
      ],
      rating: 3.9,
      totalReviews: 44,
      issuesReported: ["Cash frequently runs low by afternoon on paydays"],
      sbiLinked: true,
      ekoId: "EKO-GGN-7706"
    },

    // ── 4.2 km ── Sector 56 / Golf Course Extension side
    {
      id: "GGN-CSP-07",
      name: "Eko SBI Banking Kiosk – Sector 56 Chowk",
      operatorName: "Demo Operator 07",
      operatorPhone: "+91 90000 00017",
      address: "Ground Floor, Huda Market, Sector 56 Main Road, Gurgaon – 122011",
      landmark: "Opposite SBI Branch Sector 56, Near Vatika Chowk",
      area: "Sector 56",
      city: "Gurgaon",
      pincode: "122011",
      coordinates: { lat: 28.4581, lng: 77.1025 },
      distanceKm: 4.2,
      status: "OPEN",
      statusReason: null,
      operatingHours: "09:30 AM – 07:00 PM",
      operatingDays: "Monday – Saturday",
      sundayOpen: false,
      cashAvailable: 73000,
      cashLastUpdated: new Date(Date.now() - 31 * 60 * 1000).toISOString(),
      cashUpdatedMinsAgo: 31,
      cashUpdateStatus: "FRESH",
      services: [
        "Cash Deposit",
        "Cash Withdrawal (AePS / Micro-ATM)",
        "New Account Opening (Savings / PMJDY)",
        "Money Transfer (IMPS / NEFT)",
        "FASTag Recharge",
        "Govt Scheme Enrolment (PMJJBY / PMSBY / APY)",
        "Bill Payments",
        "Aadhaar Seeding"
      ],
      rating: 4.6,
      totalReviews: 189,
      issuesReported: [],
      sbiLinked: true,
      ekoId: "EKO-GGN-7707"
    },

    // ── 5.0 km ── Palam Vihar
    {
      id: "GGN-CSP-08",
      name: "Eko SBI Grahak Point – Palam Vihar Extension",
      operatorName: "Demo Operator 08",
      operatorPhone: "+91 90000 00018",
      address: "Shop 11, B-Block Market, Palam Vihar Extension, Sector 2, Gurgaon – 122017",
      landmark: "Near Palam Vihar Extension Bus Stand, B-Block",
      area: "Palam Vihar Extension",
      city: "Gurgaon",
      pincode: "122017",
      coordinates: { lat: 28.5061, lng: 77.0612 },
      distanceKm: 5.0,
      status: "CLOSED",
      statusReason: "Operator on medical leave. Kiosk will reopen on 27-Nov-2026.",
      operatingHours: "09:00 AM – 06:00 PM",
      operatingDays: "Monday – Friday",
      sundayOpen: false,
      cashAvailable: 0,
      cashLastUpdated: new Date(Date.now() - 1440 * 60 * 1000).toISOString(),
      cashUpdatedMinsAgo: 1440,
      cashUpdateStatus: "OUTDATED",
      services: [
        "Cash Deposit",
        "Cash Withdrawal (AePS)",
        "Money Transfer (IMPS / NEFT)",
        "Balance Enquiry"
      ],
      rating: 4.0,
      totalReviews: 57,
      issuesReported: ["Extended closure due to operator leave"],
      sbiLinked: true,
      ekoId: "EKO-GGN-7708"
    },

    // ── 5.9 km ── Sector 14 / Old Gurgaon
    {
      id: "GGN-CSP-09",
      name: "Eko SBI Mini Branch – Sector 14 Huda Market",
      operatorName: "Demo Operator 09",
      operatorPhone: "+91 90000 00019",
      address: "Shop 3, Huda Shopping Complex, Sector 14, Old Gurgaon – 122001",
      landmark: "Ground Floor, Beside PNB ATM, Sector 14 Market",
      area: "Sector 14, Old Gurgaon",
      city: "Gurgaon",
      pincode: "122001",
      coordinates: { lat: 28.5112, lng: 77.0734 },
      distanceKm: 5.9,
      status: "OPEN",
      statusReason: null,
      operatingHours: "09:00 AM – 05:30 PM",
      operatingDays: "Monday – Saturday",
      sundayOpen: false,
      cashAvailable: 54000,
      cashLastUpdated: new Date(Date.now() - 55 * 60 * 1000).toISOString(),
      cashUpdatedMinsAgo: 55,
      cashUpdateStatus: "FRESH",
      services: [
        "Cash Deposit",
        "Cash Withdrawal (AePS / Micro-ATM)",
        "New Account Opening (Savings / PMJDY)",
        "Money Transfer (IMPS / NEFT)",
        "Social Security Schemes",
        "Bill Payments",
        "Aadhaar Seeding & Update",
        "Passbook Printing"
      ],
      rating: 4.4,
      totalReviews: 98,
      issuesReported: [],
      sbiLinked: true,
      ekoId: "EKO-GGN-7709"
    },

    // ── 7.3 km ── Manesar side
    {
      id: "GGN-CSP-10",
      name: "Eko SBI Kiosk – Udyog Vihar Phase 5",
      operatorName: "Demo Operator 10",
      operatorPhone: "+91 90000 00020",
      address: "Plot No. 423, Udyog Vihar Phase 5, Near IMT Manesar Highway, Gurgaon – 122016",
      landmark: "Ground Floor, opposite BATA Factory Gate, Udyog Vihar Phase 5",
      area: "Udyog Vihar Phase 5",
      city: "Gurgaon",
      pincode: "122016",
      coordinates: { lat: 28.4699, lng: 77.0532 },
      distanceKm: 7.3,
      status: "OPEN",
      statusReason: null,
      operatingHours: "08:00 AM – 05:00 PM",
      operatingDays: "Monday – Saturday",
      sundayOpen: false,
      cashAvailable: 150000,
      cashLastUpdated: new Date(Date.now() - 22 * 60 * 1000).toISOString(),
      cashUpdatedMinsAgo: 22,
      cashUpdateStatus: "FRESH",
      services: [
        "Cash Deposit",
        "Cash Withdrawal (AePS / Micro-ATM / Debit Card)",
        "New Account Opening (Savings / PMJDY / Current)",
        "Money Transfer (IMPS / NEFT / RTGS)",
        "Salary Account Processing Assistance",
        "Bill Payments",
        "FASTag Recharge",
        "Govt Scheme Enrolment",
        "Aadhaar Seeding"
      ],
      rating: 4.5,
      totalReviews: 267,
      issuesReported: [],
      sbiLinked: true,
      ekoId: "EKO-GGN-7710"
    }
  ],

  serviceRequests: [
    {
      id: "REQ-GGN-001",
      customerName: "Demo Customer 01",
      customerPhone: "+91 90000 00101",
      serviceType: "New Account Opening (Savings/PMJDY)",
      targetCspId: "GGN-CSP-01",
      status: "PENDING_OPERATOR_VERIFICATION",
      createdAt: new Date(Date.now() - 95 * 60 * 1000).toISOString(),
      details: {
        idProofType: "Aadhaar Card",
        idNumberMasked: "XXXX-XXXX-0000",
        addressProof: "Aadhaar e-KYC Consent",
        initialDepositExpected: 0,
        notes: "Zero-balance PMJDY account. Aadhaar + mobile registered."
      },
      auditTrail: [
        { time: new Date(Date.now() - 95 * 60 * 1000).toISOString(), action: "Preliminary data collected by Service Request Agent", actor: "AI_AGENT_3" }
      ]
    },
    {
      id: "REQ-GGN-002",
      customerName: "Demo Customer 02",
      customerPhone: "+91 90000 00102",
      serviceType: "Money Transfer (IMPS)",
      targetCspId: "GGN-CSP-04",
      status: "IN_PROGRESS",
      createdAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      details: {
        transferAmount: 15000,
        beneficiaryBank: "Demo Bank, Demo City",
        notes: "IFSC: DEMO0000001. Beneficiary name verified."
      },
      auditTrail: [
        { time: new Date(Date.now() - 30 * 60 * 1000).toISOString(), action: "Request routed to Sikanderpur CSP by Service Request Agent", actor: "AI_AGENT_3" },
        { time: new Date(Date.now() - 15 * 60 * 1000).toISOString(), action: "Operator commenced biometric verification", actor: "CSP_OPERATOR_HUMAN" }
      ]
    }
  ],

  feedbackList: [
    {
      id: "FB-GGN-01",
      cspId: "GGN-CSP-06",
      customerName: "Demo Customer 03",
      rating: 2,
      category: "CASH_SHORTAGE",
      comment: "Cash ran out before 2 PM at South City kiosk. I had come specifically for ₹8,000 AePS withdrawal. Very disappointing.",
      urgency: "HIGH",
      createdAt: new Date(Date.now() - 200 * 60 * 1000).toISOString(),
      status: "FLAGGED_FOR_REVIEW"
    },
    {
      id: "FB-GGN-02",
      cspId: "GGN-CSP-04",
      customerName: "Demo Customer 04",
      rating: 5,
      category: "SERVICE_QUALITY",
      comment: "The operator at Sikanderpur is excellent! Helped me open PMJDY account for my house help. Very patient and explained everything properly. Even Sunday mein open tha!",
      urgency: "LOW",
      createdAt: new Date(Date.now() - 110 * 60 * 1000).toISOString(),
      status: "RESOLVED"
    },
    {
      id: "FB-GGN-03",
      cspId: "GGN-CSP-08",
      customerName: "Demo Customer 05",
      rating: 1,
      category: "AVAILABILITY_TIMING",
      comment: "Reached Palam Vihar kiosk at 10 AM. Gate was locked. No notice on the door. Wasted 1 hour travelling. Need proper holiday notice.",
      urgency: "CRITICAL",
      createdAt: new Date(Date.now() - 320 * 60 * 1000).toISOString(),
      status: "FLAGGED_FOR_REVIEW"
    },
    {
      id: "FB-GGN-04",
      cspId: "GGN-CSP-02",
      customerName: "Demo Customer 06",
      rating: 5,
      category: "SERVICE_QUALITY",
      comment: "The operator at Cyber City CSP is super efficient. Done ₹50,000 cash deposit in under 5 minutes. Best kiosk near Cyber City!",
      urgency: "LOW",
      createdAt: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
      status: "RESOLVED"
    },
    {
      id: "FB-GGN-05",
      cspId: "GGN-CSP-03",
      customerName: "Demo Customer 07",
      rating: 3,
      category: "TECHNICAL_CONNECTIVITY",
      comment: "SBI terminal was offline again today at DLF Ph-2 kiosk. This keeps happening every few weeks. Please fix the connectivity issue.",
      urgency: "MEDIUM",
      createdAt: new Date(Date.now() - 75 * 60 * 1000).toISOString(),
      status: "FLAGGED_FOR_REVIEW"
    }
  ],

  auditLogs: [
    {
      id: "LOG-GGN-001",
      timestamp: new Date(Date.now() - 95 * 60 * 1000).toISOString(),
      orchestratorSessionId: "sess-GGN-91234",
      intentDetected: "MULTI_AGENT_CASH_AND_LOCATOR",
      agentsInvoked: ["CSP Locator Agent", "Cash Availability Agent"],
      outcome: "Found 7 open CSPs near DLF Phase 3. Best match: GGN-CSP-04 (₹1,20,000 cash, 2.1 km). Session logged.",
      humanInTheLoop: true
    },
    {
      id: "LOG-GGN-002",
      timestamp: new Date(Date.now() - 95 * 60 * 1000).toISOString(),
      orchestratorSessionId: "sess-GGN-91235",
      intentDetected: "SERVICE_REQUEST_SUBMISSION",
      agentsInvoked: ["Service Request Agent"],
      outcome: "REQ-GGN-001 drafted for PMJDY account opening. Routed to GGN-CSP-01 operator queue. Human verification required.",
      humanInTheLoop: true
    }
  ]
};

// ---- Encryption at rest -------------------------------------------------
// data.json holds customer data, so it is stored as AES-256-GCM ciphertext.
// The key comes from DATA_KEY in server/.env (never committed). Either 64 hex
// characters or any passphrase (hashed with SHA-256).
// Files written before encryption was added (plain JSON) are still read and
// are re-encrypted on the next save.
const ENVELOPE = 'aes-256-gcm-v1';

function dataKey() {
  const raw = process.env.DATA_KEY;
  if (!raw) throw new Error('DATA_KEY is not set. Add it to server/.env (see .env.example).');
  return /^[0-9a-f]{64}$/i.test(raw)
    ? Buffer.from(raw, 'hex')
    : crypto.createHash('sha256').update(raw).digest();
}

function encrypt(plainText) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', dataKey(), iv);
  const data = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  return JSON.stringify({
    enc: ENVELOPE,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64')
  });
}

function decrypt(envelopeText) {
  const env = JSON.parse(envelopeText);
  const decipher = crypto.createDecipheriv('aes-256-gcm', dataKey(), Buffer.from(env.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(env.tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(env.data, 'base64')), decipher.final()]).toString('utf8');
}

function readDbFile() {
  const text = fs.readFileSync(DB_FILE, 'utf-8');
  const parsed = JSON.parse(text);
  return parsed && parsed.enc === ENVELOPE ? JSON.parse(decrypt(text)) : parsed;
}

function writeDbFile(data) {
  // Write to a temp file first, so a crash never leaves a half-written database
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, encrypt(JSON.stringify(data)));
  fs.renameSync(tmp, DB_FILE);
}

function getDb() {
  if (!fs.existsSync(DB_FILE)) {
    // The hosted demo service seeds fictional data only (HOSTED_DEMO_MODE=true). Other environments use initialData.
    const seed = process.env.HOSTED_DEMO_MODE === 'true' ? require('./demo_seed') : initialData;
    writeDbFile(seed);
    return seed;
  }
  // A wrong or missing key throws here on purpose, so seed data can never overwrite real records
  return readDbFile();
}

function saveDb(data) {
  writeDbFile(data);
}

module.exports = { getDb, saveDb, initialData };
