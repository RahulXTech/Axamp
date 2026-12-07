/*
 * Everything the Lead Leakage Audit PDF shows, from one lead.
 *
 * The numbers come only from the website's own maths
 * (src/data/packageBuilder.js: fromQuery + report), with the lead's answers
 * as stored in MongoDB (lead.audit.query) — so the PDF always agrees with
 * the report page the visitor saw. Nothing here re-implements a formula
 * the website already has; the per-stage figures below are differences
 * of the website's own stage numbers.
 */
import { fromQuery, funnelSteps, report as buildReport } from '../../../src/data/packageBuilder.js'
import { inr } from '../../../src/data/packages.js'
import { site } from '../../../src/data/site.js'
import { CONTACT_EMAIL, GAP_CLOSE_SHARE, TEMPLATE_VERSION, cover, gaps, stages as stageCopy } from './content.js'
import { keepDrawable } from './fonts.js'

const num = (n) => n.toLocaleString('en-IN')

// "23 Nov 2026", in India time
export const formatDate = (date) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(date))

// site.phone '+91-8826088011' → '+91 88260 88011' (as printed in the sample)
export function formatPhone(phone) {
  const d = String(phone).replace(/\D/g, '')
  return d.length === 12 && d.startsWith('91') ? `+91 ${d.slice(2, 7)} ${d.slice(7)}` : phone
}

// The visitor's name as typed, tidied: one space between words, at most 60 characters,
// and only characters the PDF font can draw
export function cleanName(name) {
  const tidy = String(name ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()
  return keepDrawable(tidy, 'Poppins-SemiBold').replace(/\s+/g, ' ').trim().slice(0, 60).trim()
}

// "Navdeep_Thakral_LeadLeakageAudit_AXL-000123.pdf" — ASCII only, safe in every email client and OS
export function reportFileName(name, leadId) {
  const ascii = String(name ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
    .replace(/_+$/, '')
  return `${ascii || 'AXAMP'}_LeadLeakageAudit_${leadId}.pdf`
}

/*
 * input: { name, leadId, submittedAt, query }  (query = lead.audit.query, e.g. "who=…&funnel=30-14-11-30-11")
 */
export function buildAuditView({ name, leadId, submittedAt, query }) {
  const { picks, drops } = fromQuery(query ?? '')
  const missing = ['category', 'project', 'ticket', 'platform', 'leads'].filter((k) => !picks[k])
  if (missing.length) throw new Error(`Audit answers are incomplete (${missing.join(', ')})`)

  const r = buildReport(picks, drops)
  const plus = r.plus ? '+' : ''
  // Out of 100, still in at each stage: [100, after Q1, …, site visits] — with Google's visit boost applied, as on the website
  const shares = r.stages.map((s) => s.share)
  // The same per month, rounded per stage by the website
  const counts = r.stages.map((s) => s.count)
  const visits100 = shares.at(-1)
  const boosted = r.visitBoost > 1

  const stages = funnelSteps.map((step, i) => {
    const copy = stageCopy[i]
    if (copy?.id !== step.id) throw new Error(`PDF copy is out of step with the website's funnel at "${step.id}"`)
    const before = shares[i]
    const after = shares[i + 1]
    const lost100 = before - after
    const lostMonth = counts[i] - counts[i + 1]
    return {
      ...copy,
      number: i + 1,
      answer: drops[step.id], // what the visitor picked
      before,
      after,
      lost100,
      lostMonth,
      lostMonthText: `${num(lostMonth)}${plus}`,
      moneyMonth: lostMonth * r.cpl,
      moneyMonthText: `${inr(lostMonth * r.cpl)}${plus}`,
      // 10×10 grid: already gone before this stage · lost here · still in
      grid: { gone: 100 - before, lost: lost100, kept: after },
      boostNote: i === funnelSteps.length - 1 && boosted ? `With Google Ads, about ${r.visitBoost}× the site visits of Meta Ads, so ${after} of 100 reach your site.` : null,
    }
  })
  const biggest = Math.max(...stages.map((s) => s.lost100))
  stages.forEach((s) => {
    s.biggestGap = s.lost100 === biggest
  })

  const gapList = gaps.map((g) => ({ ...g, value: g.stages.reduce((sum, i) => sum + stages[i].lost100, 0) }))
  const project = picks.project.label
  const ticket = picks.ticket.label
  const platform = picks.platform.label

  return {
    templateVersion: TEMPLATE_VERSION,
    leadId,
    fileName: reportFileName(name, leadId),
    preparedFor: cleanName(name),
    date: formatDate(submittedAt ?? new Date()),

    chips: [
      { label: 'You are', value: picks.category.label },
      { label: 'Project', value: project },
      { label: 'Ticket size', value: ticket },
      { label: 'Platform', value: platform },
      { label: 'Leads', value: `${picks.leads.perDay}${plus}/day`, extra: `(${num(r.leadsPerMonth)}${plus}/month)` },
    ],

    visits100,
    leak100: 100 - visits100,

    stats: [
      { label: 'MONTHLY AD SPEND', value: `${inr(r.adSpend)}${plus}` },
      { label: 'LEADS / MONTH', value: `${num(r.leadsPerMonth)}${plus}` },
      { label: 'SITE VISITS / MONTH', value: `${num(r.siteVisits)}${plus}` },
      { label: 'COST PER SITE VISIT', value: r.costPerVisit ? inr(r.costPerVisit) : '—', loss: true },
      { label: 'LEADS LOST / MONTH', value: `${num(r.leadLoss)}${plus}`, loss: true },
      { label: 'MONEY LOST / MONTH', value: `${inr(r.moneyLoss)}${plus}`, loss: true },
    ],

    bars: [
      { label: 'Leads', value: 100, strong: true },
      ...stages.map((s, i) => ({ label: s.bar, value: s.after, lost: s.lost100, lostLabel: s.barLoss, strong: i === stages.length - 1, visits: i === stages.length - 1 })),
    ],
    barsNote: cover.barsNote,
    footnote:
      `Estimate based on an average cost per lead of ${inr(r.cpl)} for ${project} · ${platform} · ${ticket}. ` +
      `Monthly figures = per-100 numbers × ${num(r.leadsPerMonth)}${plus} leads.` +
      (boosted ? ` Site visits include Google Ads’ ${r.visitBoost}× visit rate.` : ''),

    stages,

    gaps: gapList,
    gapsTotal: 100 - visits100,

    closes: {
      leads: `${num(Math.round(r.leadLoss * GAP_CLOSE_SHARE))}${plus}`,
      money: `${inr(Math.round(r.moneyLoss * GAP_CLOSE_SHARE))}${plus}`,
    },
    monthlyLoss: `${inr(r.moneyLoss)}${plus}`,

    contact: { phone: formatPhone(site.phone), email: CONTACT_EMAIL, website: 'axamp.com' },
    company: { name: site.legalName, website: 'axamp.com' },

    // The raw figures, for tests and the email (Phase 3)
    numbers: {
      cpl: r.cpl,
      adSpend: r.adSpend,
      leadsPerMonth: r.leadsPerMonth,
      siteVisits: r.siteVisits,
      costPerVisit: r.costPerVisit,
      leadLoss: r.leadLoss,
      moneyLoss: r.moneyLoss,
      visitBoost: r.visitBoost,
      plus: r.plus,
    },
  }
}
