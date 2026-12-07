// Request bodies shaped exactly like the website's forms send them today

export const INGEST_KEY = 'test-ingest-key-0123456789abcdef0123456789'
export const auth = { Authorization: `Bearer ${INGEST_KEY}` }

// Contact page (src/components/ContactForm.jsx)
export const contactBody = () => ({
  name: 'Priya Mehta',
  phone: '+91 98765 43210',
  email: 'Priya@Example.com',
  business: 'Mehta Builders',
  industry: 'Real Estate',
  needs: ['Performance marketing', 'UGC content creation'],
  budget: '₹1L – ₹2L',
  method: 'WhatsApp',
  message: 'Launching a new tower in Noida next month.',
})

// The answers in the sample PDF (Rise Realty): Channel Partner, Commercial, ₹2Cr, Meta, 20/day, funnel 30-14-11-30-11
export const RISE_QUERY = 'who=channel-partner&project=commercial&ticket=2cr&platform=meta&leads=20&funnel=30-14-11-30-11'
export const reportLink = (query = RISE_QUERY) => `https://axamp.com/build-package/report?${query}`

// "Find the reason" on the lead loss report (src/components/ReasonForm.jsx)
export const auditBody = (query = RISE_QUERY) => ({
  name: 'Navdeep Thakral',
  email: 'navdeep@example.com',
  phone: '9876543210',
  industry: 'Real Estate',
  source: 'Lead loss report — Find the reason',
  report: [
    {
      title: 'Your project',
      rows: [
        ['I am', 'Channel Partner'],
        ['Project type', 'Commercial'],
        ['Ticket size', '₹2Cr'],
        ['Preferred platform', 'Meta Ads'],
        ['Leads needed', '20 leads per day (600 a month)'],
      ],
    },
    {
      title: 'Your sales funnel (out of 100 leads)',
      rows: [['Out of 100 leads, how many didn’t pick up your first call?', '30 leads', 'Leads remaining: 70 out of 100']],
    },
  ],
  message: `Report link: ${reportLink(query)}`,
})
