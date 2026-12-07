/*
 * Renders a sample Lead Leakage Audit PDF for review — no database needed.
 *
 *   npm run pdf:sample -- [out.pdf] [--name "Navdeep Thakral"] [--query "who=…&funnel=…"] [--lead AXL-000123]
 *
 * Defaults to the answers in the approved sample (Rise Realty).
 */
import fs from 'node:fs'
import path from 'node:path'

import { renderAuditPdf } from '../src/pdf/renderAuditPdf.js'
import { buildAuditView } from '../src/pdf/viewModel.js'

const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const out = path.resolve(args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) ?? 'sample-audit.pdf')

const view = buildAuditView({
  name: opt('name', 'Navdeep Thakral'),
  leadId: opt('lead', 'AXL-000001'),
  submittedAt: new Date(),
  query: opt('query', 'who=channel-partner&project=commercial&ticket=2cr&platform=meta&leads=20&funnel=30-14-11-30-11'),
})

const started = performance.now()
const pdf = await renderAuditPdf(view)
fs.writeFileSync(out, pdf)
console.log(`${out}\n${(pdf.length / 1024).toFixed(0)} KB · ${Math.round(performance.now() - started)} ms · ${Math.round(process.memoryUsage().rss / 1e6)} MB memory`)
