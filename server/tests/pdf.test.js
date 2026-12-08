// Phase 2 — the personalised Lead Leakage Audit PDF: numbers, layout, storage and the admin API
import fs from 'node:fs'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { categories, funnelSteps, dropOptions, leadTargets, platforms, projectTypes, report, ticketsFor, fromQuery } from '../../src/data/packageBuilder.js'
import { createApp } from '../src/app.js'
import { GeneratedReport, Lead } from '../src/models/index.js'
import { cover, gaps, nextStep, stages as stageCopy, TEMPLATE_VERSION } from '../src/pdf/content.js'
import { openFont } from '../src/pdf/fonts.js'
import { renderAuditPdf } from '../src/pdf/renderAuditPdf.js'
import { buildAuditView, cleanName, formatPhone, reportFileName } from '../src/pdf/viewModel.js'
import { generateReport, ReportNotPossibleError, setRenderer } from '../src/services/pdfService.js'
import { fileInfo, reportKey, saveFile, storageRoot } from '../src/services/storageService.js'
import { clearDb, startDb, stopDb } from './helpers/db.js'
import { auditBody, auth, contactBody, RISE_QUERY } from './helpers/fixtures.js'

const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789abcdef01234567890' }
const view = (query = RISE_QUERY, extra = {}) => buildAuditView({ name: 'Navdeep Thakral', leadId: 'AXL-000001', submittedAt: '2026-12-07T06:00:00Z', query, ...extra })

// Every funnel answer the website's form can produce (3 options × 5 questions = 243)
function allFunnels() {
  let paths = [{ left: 100, drops: [] }]
  funnelSteps.forEach((_, i) => {
    paths = paths.flatMap(({ left, drops }) => dropOptions(left, i).options.map((d) => ({ left: left - d, drops: [...drops, d] })))
  })
  return paths.map((p) => p.drops.join('-'))
}
// Every project answer (who × project × ticket × platform × leads)
function allPicks() {
  const out = []
  for (const who of categories)
    for (const project of projectTypes)
      for (const ticket of ticketsFor(project))
        for (const platform of platforms)
          for (const leads of leadTargets) out.push(`who=${who.id}&project=${project.id}&ticket=${ticket.id}&platform=${platform.id}&leads=${leads.id}`)
  return out
}

/* ── The numbers ─────────────────────────────────────────────────────── */

describe('numbers come from the website', () => {
  it('matches the website for the sample answers (Commercial · Meta · ₹2Cr, 20/day)', () => {
    const v = view()
    expect(v.numbers).toMatchObject({ cpl: 1800, adSpend: 1080000, leadsPerMonth: 600, siteVisits: 24, costPerVisit: 45000, leadLoss: 576, moneyLoss: 1036800, visitBoost: 1 })
    expect(v.stats.map((s) => s.value)).toEqual(['₹10,80,000', '600', '24', '₹45,000', '576', '₹10,36,800'])
    expect(v.visits100).toBe(4)
    expect(v.leak100).toBe(96)
    expect(v.stages.map((s) => s.lostMonth)).toEqual([180, 84, 66, 180, 66])
    expect(v.stages.map((s) => s.moneyMonthText)).toEqual(['₹3,24,000', '₹1,51,200', '₹1,18,800', '₹3,24,000', '₹1,18,800'])
    expect(v.stages.map((s) => s.after)).toEqual([70, 56, 45, 15, 4])
    expect(v.stages.filter((s) => s.biggestGap).map((s) => s.number)).toEqual([1, 4]) // a tie: both shown
    expect(v.gaps.map((g) => g.value)).toEqual([44, 41, 11])
    expect(v.closes).toEqual({ leads: '288', money: '₹5,18,400' })
    expect(v.monthlyLoss).toBe('₹10,36,800')
    expect(v.footnote).toContain('₹1,800')
  })

  it('agrees with the website report for every funnel answer', () => {
    const picks = fromQuery(RISE_QUERY).picks
    for (const funnel of allFunnels()) {
      const q = `who=channel-partner&project=commercial&ticket=2cr&platform=meta&leads=20&funnel=${funnel}`
      const v = view(q)
      const r = report(picks, fromQuery(q).drops)
      expect(v.stages.reduce((n, s) => n + s.lost100, 0)).toBe(100 - v.visits100)
      expect(v.stages.reduce((n, s) => n + s.lostMonth, 0)).toBe(r.leadLoss)
      expect(v.stages.reduce((n, s) => n + s.moneyMonth, 0)).toBe(r.moneyLoss)
      expect(v.gaps.reduce((n, g) => n + g.value, 0)).toBe(v.gapsTotal)
      expect(v.visits100).toBeGreaterThanOrEqual(3)
      for (const s of v.stages) expect(s.grid.gone + s.grid.lost + s.grid.kept).toBe(100)
    }
  })

  it('agrees with the website report for every project answer', () => {
    for (const picksQuery of allPicks()) {
      const q = `${picksQuery}&funnel=35-13-10-27-11`
      const v = view(q)
      const r = report(fromQuery(q).picks, fromQuery(q).drops)
      expect(v.numbers).toMatchObject({ cpl: r.cpl, adSpend: r.adSpend, leadLoss: r.leadLoss, moneyLoss: r.moneyLoss, siteVisits: r.siteVisits })
      expect(v.stages.reduce((n, s) => n + s.lostMonth, 0)).toBe(r.leadLoss)
    }
  })

  it('explains the Google Ads visit boost where the website applies it', () => {
    const v = view('who=developer&project=residential&ticket=10cr&platform=google&leads=100&funnel=40-15-11-24-7')
    expect(v.numbers.visitBoost).toBeGreaterThan(1)
    expect(v.stages[4].boostNote).toMatch(/Google Ads/)
    expect(v.stages.slice(0, 4).every((s) => s.boostNote === null)).toBe(true)
    expect(v.footnote).toMatch(/Google Ads’ \d+× visit rate/)
    expect(view().stages[4].boostNote).toBeNull()
  })

  it('refuses incomplete answers', () => {
    expect(() => view('who=developer&project=residential')).toThrow(/incomplete/)
    expect(() => view('')).toThrow(/incomplete/)
  })

  it('keeps the PDF copy in step with the website funnel', () => {
    expect(stageCopy.map((s) => s.id)).toEqual(funnelSteps.map((s) => s.id))
  })
})

/* ── Names, files, glyphs ────────────────────────────────────────────── */

describe('names and file names', () => {
  it('tidies the name and keeps what the font can draw', () => {
    expect(cleanName('  navdeep   Thakral ')).toBe('navdeep Thakral')
    expect(cleanName('Rahul 😀 Kumar')).toBe('Rahul Kumar')
    expect(cleanName('राहुल कुमार')).toBe('राहुल कुमार') // Poppins draws Devanagari
    expect(cleanName('x'.repeat(200))).toHaveLength(60)
    expect(cleanName(undefined)).toBe('')
  })

  it('makes safe ASCII file names', () => {
    expect(reportFileName('Navdeep Thakral', 'AXL-000123')).toBe('Navdeep_Thakral_LeadLeakageAudit_AXL-000123.pdf')
    expect(reportFileName('José Ñúñez', 'AXL-000001')).toBe('Jose_Nunez_LeadLeakageAudit_AXL-000001.pdf')
    expect(reportFileName('../../etc/passwd', 'AXL-000001')).toBe('etc_passwd_LeadLeakageAudit_AXL-000001.pdf')
    expect(reportFileName('राहुल', 'AXL-000001')).toBe('AXAMP_LeadLeakageAudit_AXL-000001.pdf')
    expect(reportFileName('"; rm -rf', 'AXL-000001')).toMatch(/^[A-Za-z0-9_-]+\.pdf$/)
  })

  it('formats the phone as printed in the sample', () => {
    expect(formatPhone('+91-8826088011')).toBe('+91 88260 88011')
  })

  it('has a glyph for every character the copy uses', () => {
    const strings = []
    const walk = (x) => (typeof x === 'string' ? strings.push(x) : x && typeof x === 'object' && Object.values(x).forEach(walk))
    walk({ cover, gaps, nextStep, stageCopy })
    const inter = openFont('Inter-Regular')
    const missing = new Set([...strings.join('')].filter((c) => c.trim() && !inter.hasGlyphForCodePoint(c.codePointAt(0))))
    expect([...missing]).toEqual([])

    // Headings are set in Poppins
    const headings = [...cover.title, nextStep.title, ...stageCopy.flatMap((s) => [s.question, ...(s.reasons ?? []).map((r) => r.title), ...(s.headline ?? []), ...(s.needed?.items ?? []).map((i) => i.title)]), ...gaps.map((g) => g.title)]
    const poppins = openFont('Poppins-SemiBold')
    const missingP = new Set([...headings.join('')].filter((c) => c.trim() && !poppins.hasGlyphForCodePoint(c.codePointAt(0))))
    expect([...missingP]).toEqual([])
  })
})

/* ── The rendered PDF ────────────────────────────────────────────────── */

async function readPdf(buf) {
  const pdf = await getDocument({ data: new Uint8Array(buf), verbosity: 0, useSystemFonts: false }).promise
  const pages = []
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n)
    const items = (await page.getTextContent()).items.filter((i) => i.str.trim())
    const ops = await page.getOperatorList()
    pages.push({ size: page.view.slice(2), items, text: items.map((i) => i.str).join(' '), ops })
  }
  return { info: (await pdf.getMetadata()).info, pages, fonts: pdf }
}

// Text sits clear of the footer line and inside the page on every page
function checkLayout(pages) {
  for (const [i, p] of pages.entries()) {
    expect(p.size[0]).toBeCloseTo(595.28, 1)
    expect(p.size[1]).toBeCloseTo(841.89, 1)
    const footer = p.items.find((it) => it.str.startsWith('AXAMP Private Limited'))
    expect(footer, `page ${i + 1} footer`).toBeTruthy()
    const footerY = footer.transform[5]
    for (const it of p.items) {
      const [, , , , x, y] = it.transform
      expect(x, `"${it.str}" off the left edge`).toBeGreaterThanOrEqual(20)
      expect(x + it.width, `"${it.str}" off the right edge`).toBeLessThanOrEqual(575.28 + 0.5)
      if (y > footerY + 1) expect(y, `page ${i + 1}: "${it.str}" runs into the footer`).toBeGreaterThan(footerY + 16)
    }
  }
}

describe('rendered PDF', () => {
  let sample
  beforeAll(async () => {
    sample = await readPdf(await renderAuditPdf(view()))
  })

  it('is four A4 pages with nothing running into a footer', () => {
    expect(sample.pages).toHaveLength(4)
    checkLayout(sample.pages)
  })

  it('shows the lead, the numbers and the next step', () => {
    const [p1, p2, p3, p4] = sample.pages.map((p) => p.text.replace(/\s+/g, ' '))
    expect(p1).toContain('Navdeep Thakral')
    expect(p1).toContain('7 Dec 2026')
    for (const v of ['₹10,80,000', '₹45,000', '576', '₹10,36,800', '₹1,800']) expect(p1).toContain(v)
    expect(p2).toMatch(/180 leads/)
    expect(p2).toContain('₹3,24,000')
    expect(p2).toContain('BIGGEST GAP')
    expect(p3).toContain('₹1,18,800')
    expect(p4).toContain('288 leads')
    expect(p4).toContain('₹5,18,400')
    expect(p4).toContain('+91 88260 88011')
    expect(p4).toContain('business@axamp.com')
    expect(p4).not.toContain('info@axamp.com')
    for (const [i, p] of sample.pages.entries()) expect(p.text).toContain(`0${i + 1} / 04`)
  })

  it('carries document details for PDF viewers', () => {
    expect(sample.info.Title).toBe('Lead Leakage Audit — Navdeep Thakral')
    expect(sample.info.Author).toBe('AXAMP Private Limited')
  })

  it('embeds its fonts (looks the same on every phone and computer)', async () => {
    const buf = await renderAuditPdf(view())
    const raw = buf.toString('latin1')
    expect(raw).toMatch(/\/FontFile2/)
    expect(raw).not.toMatch(/\/BaseFont\s*\/(Helvetica|Times|Courier)/)
  })

  it.each([
    ['Google Ads, 100/day, ₹10Cr, long name', 'who=developer&project=residential&ticket=10cr&platform=google&leads=100&funnel=40-15-11-24-7', 'Venkataraghavan Subramaniam Iyer-Chandrasekharan Properties'],
    ['plot, fewest drops', 'who=other&project=plot&ticket=1.5cr&platform=google&leads=10&funnel=30-11-9-20-5', 'राहुल कुमार'],
    ['commercial, most drops', 'who=developer&project=commercial&ticket=upto-50l&platform=meta&leads=50&funnel=40-15-11-24-7', ''],
  ])('stays at four clean pages: %s', async (_label, query, name) => {
    const v = buildAuditView({ name, leadId: 'AXL-999999', submittedAt: new Date(), query })
    const { pages } = await readPdf(await renderAuditPdf(v))
    expect(pages).toHaveLength(4)
    checkLayout(pages)
    if (!name) expect(pages[0].text).toContain('Prepared for you')
  })

  it('renders fast and small enough for a shared server and an email attachment', async () => {
    const started = performance.now()
    const buf = await renderAuditPdf(view())
    expect(performance.now() - started).toBeLessThan(5000)
    expect(buf.length).toBeLessThan(1024 * 1024)
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-')
  })
})

/* ── Storage, service and admin API (in-memory MongoDB) ──────────────── */

describe('private storage', () => {
  it('refuses keys that could leave the storage folder', async () => {
    for (const key of ['../x.pdf', '/etc/passwd', '2026/../../x.pdf', 'a//b.pdf', '.hidden', 'C:\\x.pdf']) {
      await expect(saveFile(key, Buffer.from('x'))).rejects.toThrow(/Invalid storage key/)
    }
  })

  it('keys by month and hash', () => {
    expect(reportKey('AXL-000123', 'abcdef0123456789', new Date('2026-12-08T00:00:00Z'))).toBe('2026/12/AXL-000123-abcdef012345.pdf')
  })
})

describe('PDF service and admin API', () => {
  const app = createApp()
  const newLead = async (body) => {
    const res = await request(app).post('/api/leads').set(auth).send(body)
    expect(res.status).toBe(201)
    return Lead.findOne({ leadId: res.body.data.leadId })
  }

  beforeAll(startDb)
  afterAll(async () => {
    await stopDb()
    fs.rmSync(storageRoot(), { recursive: true, force: true })
  })
  beforeEach(clearDb)
  afterEach(() => setRenderer(null))

  it('makes, records and stores the PDF for a Get Audit lead', async () => {
    const lead = await newLead(auditBody())
    const r = await generateReport(lead)
    expect(r).toMatchObject({ leadId: lead.leadId, templateVersion: TEMPLATE_VERSION, status: 'generated', storage: { driver: 'local' } })
    expect(r.fileName).toBe(`Navdeep_Thakral_LeadLeakageAudit_${lead.leadId}.pdf`)
    expect(r.sha256).toMatch(/^[a-f0-9]{64}$/)
    expect((await fileInfo(r.storage.key)).size).toBe(r.sizeBytes)
    expect(r.storage.key).not.toMatch(/[\\:]|^\//) // a key, not a server path
    expect((await Lead.findById(lead._id)).automation.pdfStatus).toBe('completed')
  })

  it('reuses the PDF on a retry, and makes a fresh one when forced', async () => {
    const lead = await newLead(auditBody())
    let renders = 0
    setRenderer(async (v) => {
      renders++
      return renderAuditPdf(v)
    })
    const first = await generateReport(lead)
    const again = await generateReport(lead)
    expect(String(again._id)).toBe(String(first._id))
    expect(renders).toBe(1)
    const forced = await generateReport(lead, { force: true })
    expect(String(forced._id)).not.toBe(String(first._id))
    expect(renders).toBe(2)
  })

  it('refuses contact leads and incomplete audits', async () => {
    const contact = await newLead(contactBody())
    await expect(generateReport(contact)).rejects.toBeInstanceOf(ReportNotPossibleError)
    const broken = await newLead({ ...auditBody(), message: 'Report link: https://axamp.com/build-package/report?who=developer' })
    await expect(generateReport(broken)).rejects.toBeInstanceOf(ReportNotPossibleError)
    expect(await GeneratedReport.countDocuments()).toBe(0)
  })

  it('records a failure so the job can be retried', async () => {
    const lead = await newLead(auditBody())
    setRenderer(async () => {
      throw new Error('renderer crashed')
    })
    await expect(generateReport(lead)).rejects.toThrow('renderer crashed')
    expect(await GeneratedReport.findOne({ lead: lead._id })).toMatchObject({ status: 'failed', error: 'renderer crashed' })
    const after = await Lead.findById(lead._id)
    expect(after.automation.pdfStatus).toBe('failed')
    expect(after.automation.lastError).toMatch(/renderer crashed/)

    setRenderer(null)
    await generateReport(lead)
    const fixed = await Lead.findById(lead._id)
    expect(fixed.automation.pdfStatus).toBe('completed')
    expect(fixed.automation.lastError).toBeUndefined()
  })

  it('needs the admin key — the website ingest key is not enough', async () => {
    const lead = await newLead(auditBody())
    expect((await request(app).get(`/api/leads/${lead.leadId}/report`)).status).toBe(401)
    expect((await request(app).get(`/api/leads/${lead.leadId}/report`).set(auth)).status).toBe(401)
    expect((await request(app).post(`/api/leads/${lead.leadId}/report`).set(auth)).status).toBe(401)
    expect(await GeneratedReport.countDocuments()).toBe(0)
  })

  it('makes and downloads the PDF, never revealing where it is kept', async () => {
    const lead = await newLead(auditBody())
    expect((await request(app).get(`/api/leads/${lead.leadId}/report`).set(ADMIN)).status).toBe(404)

    const made = await request(app).post(`/api/leads/${lead.leadId}/report`).set(ADMIN)
    expect(made.status).toBe(201)
    expect(made.body.data).toMatchObject({ leadId: lead.leadId, status: 'generated', templateVersion: TEMPLATE_VERSION })
    expect(JSON.stringify(made.body)).not.toMatch(/storage|reports|\.tmp|[A-Z]:\\/i)

    const res = await request(app).get(`/api/leads/${String(lead._id)}/report`).set(ADMIN).buffer(true).parse((r, cb) => {
      const chunks = []
      r.on('data', (c) => chunks.push(c))
      r.on('end', () => cb(null, Buffer.concat(chunks)))
    })
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('application/pdf')
    expect(res.headers['content-disposition']).toBe(`attachment; filename="Navdeep_Thakral_LeadLeakageAudit_${lead.leadId}.pdf"`)
    expect(res.headers['cache-control']).toBe('private, no-store')
    expect(res.body.subarray(0, 5).toString()).toBe('%PDF-')
    expect(res.body.length).toBe(made.body.data.sizeBytes)

    const inline = await request(app).get(`/api/leads/${lead.leadId}/report?disposition=inline`).set(ADMIN)
    expect(inline.headers['content-disposition']).toMatch(/^inline;/)
  })

  it('answers clearly for bad ids, unknown leads and contact leads', async () => {
    const contact = await newLead(contactBody())
    expect((await request(app).get('/api/leads/not-an-id/report').set(ADMIN)).body.error.code).toBe('INVALID_LEAD_ID')
    expect((await request(app).get('/api/leads/AXL-999999/report').set(ADMIN)).status).toBe(404)
    expect((await request(app).get('/api/leads/0123456789abcdef01234567/report').set(ADMIN)).status).toBe(404)
    const res = await request(app).post(`/api/leads/${contact.leadId}/report`).set(ADMIN)
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('REPORT_NOT_POSSIBLE')
  })
})
