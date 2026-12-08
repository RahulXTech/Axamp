// Reading Get Audit answers from the report link — no database needed
import { describe, expect, it } from 'vitest'

import { findReportUrl, parseAudit } from '../src/services/auditService.js'
import { fromQuery, report } from '../../src/data/packageBuilder.js'
import { RISE_QUERY, reportLink } from './helpers/fixtures.js'

describe('findReportUrl', () => {
  it('finds the report link in the message the form sends', () => {
    const url = findReportUrl(`Report link: ${reportLink()}`)
    expect(url.pathname).toBe('/free-audit/report')
    expect(url.searchParams.get('who')).toBe('channel-partner')
  })

  it('ignores other links and trailing punctuation', () => {
    const url = findReportUrl(`See https://axamp.com/about and ${reportLink()}).`)
    expect(url.searchParams.get('funnel')).toBe('30-14-11-30-11')
  })

  it('returns null when there is no report link', () => {
    expect(findReportUrl('Hello', 'https://axamp.com/contact')).toBeNull()
    expect(findReportUrl(undefined)).toBeNull()
  })
})

describe('parseAudit', () => {
  it('reads every answer from the Rise Realty sample', () => {
    const a = parseAudit({ message: `Report link: ${reportLink()}` })
    expect(a.valid).toBe(true)
    expect(a.answers).toEqual({
      category: { id: 'channel-partner', label: 'Channel Partner' },
      project: { id: 'commercial', label: 'Commercial' },
      ticket: { id: '2cr', label: '₹2Cr' },
      platform: { id: 'meta', label: 'Meta Ads' },
      leads: { id: '20', label: '20 leads per day', perDay: 20, plus: false },
    })
    expect(a.funnel.map((s) => s.dropped)).toEqual([30, 14, 11, 30, 11])
    expect(a.funnel.map((s) => s.remaining)).toEqual([70, 56, 45, 15, 4])
    expect(a.funnelAdjusted).toBe(false)
  })

  it('works out the same numbers as the website report page', () => {
    const a = parseAudit({ message: reportLink() })
    const { picks, drops } = fromQuery(RISE_QUERY)
    const r = report(picks, drops)
    expect(a.numbers).toMatchObject({
      cpl: r.cpl,
      leadsPerMonth: 600,
      adSpend: r.adSpend,
      siteVisits: 24, // 4 of every 100, as in the sample PDF
      leadLoss: 576, // as in the sample PDF
      moneyLoss: r.moneyLoss,
      costPerVisit: r.costPerVisit,
    })
    expect(a.recommendedPlan.id).toBe('full-ads') // commercial → Full Ads
  })

  it('keeps only the report parameters (drops utm_* and the like)', () => {
    const a = parseAudit({ message: `${reportLink()}&utm_source=wa&fbclid=x` })
    expect(a.query).toBe(RISE_QUERY)
    expect(a.reportUrl).toBe(reportLink())
  })

  it('marks the audit invalid when the link is missing', () => {
    expect(parseAudit({ message: 'no link here' })).toEqual({ valid: false, invalidReason: 'No report link was sent with the lead' })
  })

  it('marks the audit invalid when an answer is missing or unknown', () => {
    const a = parseAudit({ message: reportLink('who=developer&project=castle&ticket=1cr&platform=meta&leads=20&funnel=30-14-11-30-11') })
    expect(a.valid).toBe(false)
    expect(a.invalidReason).toMatch(/project/)
  })

  it('flags a funnel answer that was not one of the options', () => {
    const a = parseAudit({ message: reportLink('who=developer&project=residential&ticket=1cr&platform=meta&leads=20&funnel=99-14-11-30-11') })
    expect(a.valid).toBe(true)
    expect(a.funnelAdjusted).toBe(true)
  })

  it('still accepts the old address of the page, /build-package/report', () => {
    const a = parseAudit({ message: `Report link: https://axamp.com/build-package/report?${RISE_QUERY}` })
    expect(a.valid).toBe(true)
  })

  it('accepts the link in a reportUrl field too', () => {
    expect(parseAudit({ reportUrl: reportLink() }).valid).toBe(true)
  })
})
