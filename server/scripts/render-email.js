/*
 * Writes the audit email to files for review — sends nothing, needs no database.
 *
 *   npm run email:sample -- [out-folder] [--name "Navdeep Thakral"] [--query "who=…&funnel=…"]
 *
 * Out: audit-email.html (open in a browser), audit-email.txt, and the subject on screen.
 */
import fs from 'node:fs'
import path from 'node:path'

import { fromQuery } from '../../src/data/packageBuilder.js'
import { inlineLogoForPreview } from '../src/email/layout.js'
import { buildAuditEmail } from '../src/services/emailService.js'

const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const outDir = path.resolve(args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) ?? '.')
const query = opt('query', 'who=channel-partner&project=commercial&ticket=2cr&platform=meta&leads=20&funnel=30-14-11-30-11')

const lead = {
  kind: 'audit',
  leadId: opt('lead', 'AXL-000001'),
  name: opt('name', 'Navdeep Thakral'),
  email: 'navdeep@example.com',
  submittedAt: new Date(),
  audit: { valid: true, query, answers: { category: { id: fromQuery(query).picks.category?.id } } },
}

const email = buildAuditEmail(lead)
fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(path.join(outDir, 'audit-email.html'), inlineLogoForPreview(email.html))
fs.writeFileSync(path.join(outDir, 'audit-email.txt'), email.text)
console.log(`Subject: ${email.subject}\n${path.join(outDir, 'audit-email.html')}\n${path.join(outDir, 'audit-email.txt')}`)
