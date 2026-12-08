// FICTIONAL demo data for the hosted demo service (HOSTED_DEMO_MODE=true).
// Every name, phone number, account and balance here is made up. Phone numbers use 90000 0000x,
// which belongs to no real person. Nothing here is copied from real customer or operator records.
// Used only when HOSTED_DEMO_MODE=true; the production seed in db.js is unchanged.

const now = Date.now();
const ago = mins => new Date(now - mins * 60 * 1000).toISOString();

module.exports = {
  userLocation: {
    area: "Demo Sector 1",
    city: "Demo City",
    state: "Demo State",
    pincode: "100001",
    coordinates: { lat: 28.4947, lng: 77.0892 }
  },

  csps: [
    {
      id: "DEMO-CSP-01",
      name: "DEMO – Kiosk 1 (Fictional)",
      operatorName: "Demo Operator A",
      operatorPhone: "+91 90000 00001",
      address: "Demo Shop 1, Demo Market, Demo Sector 1, Demo City – 100001",
      landmark: "Demo landmark (fictional)",
      area: "Demo Sector 1",
      city: "Demo City",
      pincode: "100001",
      coordinates: { lat: 28.4982, lng: 77.0901 },
      distanceKm: 0.4,
      status: "OPEN",
      statusReason: null,
      operatingHours: "09:00 AM – 07:00 PM",
      operatingDays: "Monday – Saturday",
      sundayOpen: false,
      cashAvailable: 62000,
      cashLastUpdated: ago(18),
      cashUpdatedMinsAgo: 18,
      cashUpdateStatus: "FRESH",
      services: ["Cash Deposit", "Cash Withdrawal (AePS / Micro-ATM)", "Balance Enquiry", "Passbook Printing"],
      rating: 4.5,
      totalReviews: 12,
      issuesReported: [],
      sbiLinked: true,
      ekoId: "DEMO-EKO-0001"
    },
    {
      id: "DEMO-CSP-02",
      name: "DEMO – Kiosk 2 (Fictional)",
      operatorName: "Demo Operator B",
      operatorPhone: "+91 90000 00002",
      address: "Demo Plot 14, Demo Chowk, Demo Sector 2, Demo City – 100002",
      landmark: "Demo landmark 2 (fictional)",
      area: "Demo Sector 2",
      city: "Demo City",
      pincode: "100002",
      coordinates: { lat: 28.4950, lng: 77.0930 },
      distanceKm: 0.9,
      status: "OPEN",
      statusReason: null,
      operatingHours: "10:00 AM – 06:00 PM",
      operatingDays: "Monday – Saturday",
      sundayOpen: false,
      cashAvailable: 15000,
      cashLastUpdated: ago(40),
      cashUpdatedMinsAgo: 40,
      cashUpdateStatus: "STALE",
      services: ["Cash Deposit", "Money Transfer (IMPS / NEFT / RTGS)", "Bill & Utility Payments"],
      rating: 4.1,
      totalReviews: 8,
      issuesReported: [],
      sbiLinked: true,
      ekoId: "DEMO-EKO-0002"
    },
    {
      id: "DEMO-CSP-03",
      name: "DEMO – Kiosk 3 (Fictional)",
      operatorName: "Demo Operator C",
      operatorPhone: "+91 90000 00003",
      address: "Demo Lane 3, Demo Colony, Demo Sector 3, Demo City – 100003",
      landmark: "Demo landmark 3 (fictional)",
      area: "Demo Sector 3",
      city: "Demo City",
      pincode: "100003",
      coordinates: { lat: 28.5010, lng: 77.0875 },
      distanceKm: 1.6,
      status: "CLOSED",
      statusReason: "Demo closure for testing the closure flow",
      operatingHours: "09:00 AM – 07:00 PM",
      operatingDays: "Monday – Saturday",
      sundayOpen: false,
      cashAvailable: 0,
      cashLastUpdated: ago(90),
      cashUpdatedMinsAgo: 90,
      cashUpdateStatus: "STALE",
      services: ["Balance Enquiry", "Passbook Printing"],
      rating: 3.9,
      totalReviews: 5,
      issuesReported: [],
      sbiLinked: true,
      ekoId: "DEMO-EKO-0003"
    }
  ],

  serviceRequests: [
    {
      id: "DEMO-REQ-001",
      customerName: "Demo Customer One",
      customerPhone: "+91 90000 00101",
      serviceType: "Cash Withdrawal (AePS / Micro-ATM)",
      targetCspId: "DEMO-CSP-01",
      status: "PENDING_OPERATOR_VERIFICATION",
      createdAt: ago(10),
      details: { amount: 2000, accountMasked: "XXXX-XXXX-1111" }
    },
    {
      id: "DEMO-REQ-002",
      customerName: "Demo Customer Two",
      customerPhone: "+91 90000 00102",
      serviceType: "Money Transfer (IMPS / NEFT / RTGS)",
      targetCspId: "DEMO-CSP-02",
      status: "COMPLETED",
      createdAt: ago(120),
      details: { amount: 5000, accountMasked: "XXXX-XXXX-2222" }
    }
  ],

  feedbackList: [
    {
      id: "DEMO-FB-01",
      cspId: "DEMO-CSP-01",
      customerName: "Demo Customer One",
      rating: 5,
      category: "SERVICE",
      comment: "Fictional demo feedback: quick service.",
      urgency: "LOW",
      createdAt: ago(200),
      status: "OPEN"
    }
  ],

  auditLogs: []
};
