// ─── Package names and prices ───────────────────────────────────────────
// The one place a package's name and monthly fee live. Used by the Packages
// page, the lead loss report and the backend's audit PDF, so keep it small:
// everything the cards and tables say is in ./packageCards.js.
//
// `fee` is in ₹ a month before GST. `null` shows "Price on request".

export const GST_RATE = 0.18

export const inr = (n) => `₹${n.toLocaleString('en-IN')}`
export const withGst = (fee) => ({ gst: Math.round(fee * GST_RATE), total: Math.round(fee * (1 + GST_RATE)) })

export const plans = [
  // Faceless
  { id: 'faceless-company', name: 'Company Branding', fee: 30000 },
  { id: 'faceless-meta', name: 'Company + Meta', fee: 50000 },
  { id: 'faceless-personal', name: 'Personal Branding', fee: 50000 },

  // With Face · UGC → Lead Generation (the report suggests 'meta-ads' or 'full-ads')
  { id: 'meta-ads', name: 'Meta Ads', fee: 65000 },
  { id: 'google-ads', name: 'Google Ads', fee: 65000 },
  { id: 'full-ads', name: 'Meta + Google Ads', fee: 100000 },

  // With Face · UGC → Branding
  { id: 'cp-branding', name: 'Personal Branding', fee: 100000 },
  { id: 'developer-branding', name: 'Enterprise Branding', fee: 120000 },
  { id: 'super-premium', name: 'Top 1% Realtors', fee: 450000 },
]

export const planById = Object.fromEntries(plans.map((p) => [p.id, p]))
