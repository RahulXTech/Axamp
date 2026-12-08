/*
 * Reads a Get Audit lead's answers from its report link and works out the
 * numbers again — with the website's own maths (src/data/packageBuilder.js),
 * so the stored numbers (and the PDF, later) always match the report page
 * the visitor saw.
 *
 * The "Find the reason" form sends the link in `message` as
 *   "Report link: https://axamp.com/free-audit/report?who=…&project=…&ticket=…&platform=…&leads=…&funnel=30-14-11-30-11"
 */
import { fromQuery, funnelSteps, report as buildReport } from '../../../src/data/packageBuilder.js'

// /build-package/report is the page's old address: still accepted
const REPORT_PATH = /\/(free-audit|build-package)\/report\/?$/
const URL_IN_TEXT = /https?:\/\/[^\s<>"']+/g
const PICK_KEYS = ['category', 'project', 'ticket', 'platform', 'leads']
const QUERY_KEYS = ['who', 'project', 'ticket', 'platform', 'leads', 'funnel']

// The first link in the text that points at the lead loss report
export function findReportUrl(...texts) {
  for (const text of texts) {
    for (const match of String(text ?? '').match(URL_IN_TEXT) ?? []) {
      try {
        const url = new URL(match.replace(/[).,;]+$/, ''))
        if (REPORT_PATH.test(url.pathname)) return url
      } catch {
        // not a URL after all
      }
    }
  }
  return null
}

const pick = (o) => (o ? { id: o.id, label: o.label } : undefined)

/*
 * → { valid: true, reportUrl, query, answers, funnel, funnelAdjusted, numbers, recommendedPlan }
 * or { valid: false, invalidReason, reportUrl?, query? } when the link is missing or incomplete.
 */
export function parseAudit({ message, reportUrl } = {}) {
  const url = findReportUrl(reportUrl, message)
  if (!url) return { valid: false, invalidReason: 'No report link was sent with the lead' }

  // Keep only the report's own parameters (drops tracking parameters such as utm_*)
  const params = new URLSearchParams()
  for (const key of QUERY_KEYS) if (url.searchParams.has(key)) params.set(key, url.searchParams.get(key))
  const query = params.toString()
  const base = { reportUrl: `${url.origin}${url.pathname}?${query}`, query }

  const { picks, drops } = fromQuery(query)
  const missing = PICK_KEYS.filter((k) => !picks[k])
  if (missing.length) return { ...base, valid: false, invalidReason: `Report link is missing or has unknown answers for: ${missing.join(', ')}` }

  // fromQuery replaces an answer that isn't one of the options with the middle one — note when that happened
  const given = (params.get('funnel') ?? '').split('-').map(Number)
  const funnelAdjusted = funnelSteps.some((s, i) => given[i] !== drops[s.id])

  const r = buildReport(picks, drops)
  const leads = picks.leads

  return {
    ...base,
    valid: true,
    answers: {
      category: pick(picks.category),
      project: pick(picks.project),
      ticket: pick(picks.ticket),
      platform: pick(picks.platform),
      leads: { id: leads.id, label: leads.label, perDay: leads.perDay, plus: !!leads.plus },
    },
    // stages[0] is "Leads received" (100); stage i + 1 is what's left after question i
    funnel: funnelSteps.map((s, i) => ({ stepId: s.id, question: s.question, dropped: drops[s.id], remaining: r.stages[i + 1].share })),
    funnelAdjusted,
    numbers: {
      cpl: r.cpl,
      leadsPerMonth: r.leadsPerMonth,
      adSpend: r.adSpend,
      siteVisits: r.siteVisits,
      costPerVisit: r.costPerVisit,
      leadLoss: r.leadLoss,
      moneyLoss: r.moneyLoss,
      visitBoost: r.visitBoost,
      plus: r.plus,
    },
    recommendedPlan: { id: r.plan.id, name: r.plan.name, fee: r.plan.fee, feeWithGst: r.planWithGst },
  }
}
