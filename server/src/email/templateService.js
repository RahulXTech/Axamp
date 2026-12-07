/*
 * Reusable email templates: one module per email in ./templates, each with
 * an id, a version and subject() / html() / text() built from a plain
 * context object. Controllers and services never hold email wording.
 *
 *   renderEmail('audit-report', ctx)  →  { template, templateVersion, subject, html, text }
 */
import { site, whatsappLink } from '../../../src/data/site.js'
import { formatPhone } from '../pdf/viewModel.js'
import * as auditReport from './templates/auditReport.js'

const templates = new Map([[auditReport.id, auditReport]])

export function renderEmail(templateId, ctx) {
  const t = templates.get(templateId)
  if (!t) throw new Error(`Unknown email template "${templateId}"`)
  return { template: t.id, templateVersion: t.version, subject: t.subject(ctx), html: t.html(ctx), text: t.text(ctx) }
}

// Which email a lead gets: Get Audit leads get the report; contact enquiries get none (agreed)
export const templateForLead = (lead) => (lead.kind === 'audit' ? auditReport.id : null)

/*
 * The audit email's context, from the lead and the PDF view model
 * (pdf/viewModel.js buildAuditView) — the same numbers as the attachment.
 */
export function auditEmailContext(lead, view) {
  const [projectChip, ticketChip, platformChip, leadsChip] = view.chips.slice(1)
  const firstName = view.preparedFor.split(' ')[0] ?? ''
  return {
    leadId: view.leadId,
    firstName,
    category: lead.audit?.answers?.category?.id ?? 'other',
    project: projectChip.value,
    summary: `${projectChip.value} · ${ticketChip.value} ticket · ${platformChip.value} · ${leadsChip.value.replace('/day', ' leads a day')}`,
    visits100: String(view.visits100),
    leadLoss: view.stats[4].value,
    moneyLoss: view.monthlyLoss,
    biggestGaps: view.stages
      .filter((s) => s.biggestGap)
      .map((s) => ({ name: `stage ${s.number} (${s.eyebrow.split('·')[1].trim().toLowerCase()})`, lost100: s.lost100 })),
    fileName: view.fileName,
    whatsappUrl: whatsappLink(`Hi AXAMP, I've read my Lead Leakage Audit (${view.leadId}). I'd like to book the 15-minute meeting.`),
    phone: formatPhone(site.phone),
    phoneTel: site.phoneTel,
    company: { legalName: site.legalName, address: site.address.short },
  }
}
