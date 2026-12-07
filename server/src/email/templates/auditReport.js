/*
 * "Your Lead Leakage Audit" — the email that carries the personalised PDF.
 *
 * Input (ctx) is built by templateService.auditEmailContext() from the lead
 * and the PDF's own view model, so the figures always match the attachment.
 * The opening line changes with who the visitor said they are (developer,
 * channel partner, other) — add a variant to `intro` for a new category.
 */
import { button, COLORS, esc, layout, p, stats } from '../layout.js'

export const id = 'audit-report'
export const version = 'audit-report@1.0.0'

const intro = {
  developer: (c) => `Here is where the leads for your ${c.project.toLowerCase()} project are going, stage by stage, and what it is costing you.`,
  'channel-partner': (c) => `Here is where the leads you work for ${c.project.toLowerCase()} projects are going, stage by stage, and what it is costing you.`,
  other: () => 'Here is where your leads are going, stage by stage, and what it is costing you.',
}

// "stage 1 (first call)", "stage 1 (first call) and stage 4 (…)" — biggest gaps tie when they lose the same share
const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`)
function leakSentence(c, wrap = (s) => s) {
  const names = list(c.biggestGaps.map((g) => wrap(g.name)))
  const n = c.biggestGaps[0].lost100
  return c.biggestGaps.length > 1
    ? `Your biggest leaks are at ${names}, where ${n} of every 100 leads drop out at each.`
    : `Your biggest leak is at ${names}, where ${n} of every 100 leads drop out.`
}

export function subject(c) {
  return c.firstName ? `${c.firstName}, your Lead Leakage Audit is ready` : 'Your Lead Leakage Audit is ready'
}

export function html(c) {
  const opening = (intro[c.category] ?? intro.other)(c)
  const body = `
${p(`Hello ${esc(c.firstName || 'there')},`)}
${p('Thank you for completing the Lead Leakage Audit on the AXAMP website. Your personalised report is attached to this email as a PDF.')}
${p(esc(opening))}
${p(`<span style="color:${COLORS.muted};font-size:13px">Based on your answers: ${esc(c.summary)}</span>`, 'margin-bottom:12px')}
${stats([
  { label: 'Site visits per 100 leads', value: c.visits100 },
  { label: 'Leads lost a month', value: c.leadLoss, alert: true },
  { label: 'Money lost a month', value: c.moneyLoss, alert: true },
])}
${p(`${leakSentence(c, (s) => `<strong>${esc(s)}</strong>`)} The report shows why it happens and what a fix looks like.`)}
${p('<strong>Your next step:</strong> a 15-minute one-to-one meeting. We will walk you through a stage-by-stage plan to close these gaps and show the system working live.')}
${button(c.whatsappUrl, 'Book your 15 minutes on WhatsApp')}
${p(`Prefer a call? Ring us on <a href="tel:${esc(c.phoneTel)}" style="color:${COLORS.ink}">${esc(c.phone)}</a>, or simply reply to this email.`)}
${p(`Regards,<br><strong>AXAMP Team</strong>`)}
${p(`<span style="color:${COLORS.muted};font-size:13px;word-break:break-all">Attached: ${esc(c.fileName)}</span>`)}`

  return layout({
    title: subject(c),
    preheader: `Only ${c.visits100} of every 100 leads reach a site visit. Your personalised report is attached.`,
    body,
    reason: 'You are receiving this email because you requested a Lead Leakage Audit on axamp.com. If this wasn’t you, reply and we will delete your details.',
    company: c.company,
  })
}

export function text(c) {
  const opening = (intro[c.category] ?? intro.other)(c)
  return `Hello ${c.firstName || 'there'},

Thank you for completing the Lead Leakage Audit on the AXAMP website. Your personalised report is attached to this email as a PDF.

${opening}

Based on your answers: ${c.summary}

- Site visits per 100 leads: ${c.visits100}
- Leads lost a month: ${c.leadLoss}
- Money lost a month: ${c.moneyLoss}

${leakSentence(c)} The report shows why it happens and what a fix looks like.

Your next step: a 15-minute one-to-one meeting. We will walk you through a stage-by-stage plan to close these gaps and show the system working live.

Book your 15 minutes on WhatsApp: ${c.whatsappUrl}
Prefer a call? Ring us on ${c.phone}, or simply reply to this email.

Regards,
AXAMP Team

Attached: ${c.fileName}

--
${c.company.legalName} · ${c.company.address}
https://axamp.com
You are receiving this email because you requested a Lead Leakage Audit on axamp.com. If this wasn't you, reply and we will delete your details.
`
}
