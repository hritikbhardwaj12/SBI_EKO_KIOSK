// CSP dataset for the locator: live kiosks from the kiosk database, plus clearly labelled MOCK kiosks
// so the locator has 30 CSPs to search. Replace mockCsps() with a real CSP feed when one is available.

// Gurugram localities used for the mock kiosks (PIN codes and centres are approximate)
const AREAS = [
  { pincode: '122001', locality: 'Old Gurgaon', lat: 28.4595, lng: 77.0266, landmark: 'Sadar Bazar Chowk' },
  { pincode: '122002', locality: 'Sector 24 / DLF', lat: 28.4947, lng: 77.0892, landmark: 'Cyber Hub & U-Block Gate' },
  { pincode: '122003', locality: 'Sikanderpur, Sector 26', lat: 28.4805, lng: 77.0963, landmark: 'Sikanderpur Metro Station' },
  { pincode: '122009', locality: 'Sector 56', lat: 28.4581, lng: 77.1025, landmark: 'HUDA Market Sector 56' },
  { pincode: '122016', locality: 'Udyog Vihar', lat: 28.4699, lng: 77.0532, landmark: 'Phase 4 Crossing' },
  { pincode: '122018', locality: 'Sector 49', lat: 28.4279, lng: 77.0570, landmark: 'Sohna Road Omaxe Mall' },
  { pincode: '122022', locality: 'Sector 50', lat: 28.4234, lng: 77.0653, landmark: 'Baani Square' },
  { pincode: '122011', locality: 'Sector 45', lat: 28.4431, lng: 77.0455, landmark: 'Sector 45 Community Centre' }
];

const HOUR_SETS = [
  '09:00 AM – 06:00 PM',
  '10:00 AM – 08:00 PM',
  ['09:00 AM – 01:00 PM', '02:00 PM – 07:00 PM'],   // two intervals in one day
  {                                                 // per-weekday schedule example
    monday: '09:00 AM – 07:00 PM',
    tuesday: '09:00 AM – 07:00 PM',
    wednesday: '09:00 AM – 07:00 PM',
    thursday: '09:00 AM – 07:00 PM',
    friday: '09:00 AM – 07:00 PM',
    saturday: '10:00 AM – 05:00 PM',
    sunday: null
  }
];

// Customer reports that the operator has CONFIRMED in the last 14 days, counted per CSP.
// These are learned from, but they never change the official status.
const REPORT_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
function confirmedClosedReports(db, nowMs = Date.now()) {
  const counts = {};
  for (const f of db.locatorFeedback || []) {
    if (f.status !== 'CONFIRMED' || f.type !== 'CLOSED') continue;
    const t = Date.parse(f.reviewedAt || f.createdAt);
    if (!(nowMs - t <= REPORT_WINDOW_MS)) continue;
    counts[f.cspId] = (counts[f.cspId] || 0) + 1;
  }
  return counts;
}

function fromDb(db) {
  const nowIso = new Date().toISOString();
  const reports = confirmedClosedReports(db);
  return (db.csps || []).map(c => ({
    confirmedClosedReports: reports[c.id] || 0,
    id: c.id,
    cspCode: c.ekoId || c.id,
    name: c.name,
    lat: c.coordinates ? c.coordinates.lat : null,
    lng: c.coordinates ? c.coordinates.lng : null,
    address: c.address,
    locality: c.area,
    city: c.city || 'Gurugram',
    state: c.state || 'Haryana',
    pincode: c.pincode,
    landmark: c.landmark || null,
    phone: c.operatorPhone || null,
    operatingHours: c.operatingHours || null,
    operatingDays: c.operatingDays || null,
    workingDays: c.operatingDays || null,
    sundayOpen: !!c.sundayOpen,
    holidays: c.holidays || [],
    specialSchedules: c.specialSchedules || {},
    timezone: c.timezone || 'Asia/Kolkata',
    status: c.status,
    statusReason: c.statusReason || null,
    lastVerifiedAt: c.cashLastUpdated || nowIso,
    lastUpdated: c.cashLastUpdated || nowIso,
    createdAt: c.createdAt || nowIso,
    updatedAt: c.cashLastUpdated || nowIso,
    services: c.services || [],
    mock: false
  }));
}

function mockCsps() {
  const out = [];
  const freshIso = new Date(Date.now() - 45 * 60 * 1000).toISOString();
  const staleIso = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(); // 10 days old (stale)
  const createdIso = '2026-01-15T09:00:00.000Z';

  for (let i = 0; i < 20; i++) {
    const area = AREAS[i % AREAS.length];
    const k = i + 1;
    // Deterministic spread of statuses: a few temporarily unavailable, a few closed, one with missing hours, one stale
    const status = i % 7 === 3 ? 'TEMPORARILY_UNAVAILABLE' : (i % 11 === 5 ? 'CLOSED' : 'OPEN');
    const schedule = i === 9 ? null : HOUR_SETS[i % HOUR_SETS.length];
    const isWeekly = schedule && typeof schedule === 'object' && !Array.isArray(schedule);
    const isSundayOpen = !isWeekly && i % 4 === 0;
    const isStale = i === 12 || i === 17;

    out.push({
      id: 'MOCK-LOC-' + String(k).padStart(2, '0'),
      cspCode: 'EKO-MOCK-' + String(k).padStart(3, '0'),
      name: `MOCK Kiosk ${k} – ${area.locality}`,
      lat: area.lat + (i % 5) * 0.0031 - 0.006,
      lng: area.lng + Math.floor(i / 5) * 0.0029 - 0.004,
      address: `Mock address ${k}, ${area.locality}, Gurugram – ${area.pincode}`,
      locality: area.locality,
      city: 'Gurugram',
      state: 'Haryana',
      pincode: area.pincode,
      landmark: `Near ${area.landmark} (mock)`,
      phone: `+91 90000 ${String(k).padStart(5, '0')}`,
      operatingHours: schedule,
      operatingDays: isSundayOpen ? 'Monday – Sunday' : 'Monday – Saturday',
      workingDays: isSundayOpen ? 'Monday – Sunday' : 'Monday – Saturday',
      sundayOpen: isSundayOpen,
      holidays: i === 6 ? [{ date: '2026-12-25', name: 'Christmas Day', closed: false, operatingHours: '10:00 AM – 02:00 PM' }] : [],
      specialSchedules: {},
      timezone: 'Asia/Kolkata',
      status,
      statusReason: status === 'OPEN' ? null : (status === 'CLOSED' ? 'Mock: closed for the day' : 'Mock: temporarily unavailable'),
      lastVerifiedAt: i === 9 ? null : (isStale ? staleIso : freshIso),
      lastUpdated: i === 9 ? null : (isStale ? staleIso : freshIso),
      createdAt: createdIso,
      updatedAt: isStale ? staleIso : freshIso,
      services: ['Cash Deposit', 'Cash Withdrawal (AePS / Micro-ATM)', 'Passbook Printing', 'Balance Enquiry'],
      mock: true
    });
  }
  return out;
}

// Every CSP the locator can search: 10 live kiosks + 20 mock kiosks = 30
function allCsps(db) {
  return fromDb(db).concat(mockCsps()).filter(c => c.lat != null && c.lng != null);
}

module.exports = { allCsps, AREAS };
