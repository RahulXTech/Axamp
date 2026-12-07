/*
 * Adds a Get Audit lead to the Google Sheet as one row, through the same
 * Apps Script web app the website's contact.php uses today
 * (docs/google-apps-script.gs, public/api/sheets.php) — no Google keys.
 *
 * The row is built exactly like contact.php builds it, column for column,
 * so rows written from here sit under the same headings as the old ones:
 *   Submitted at · Name · Email · Mobile · one column per report row
 *   ("value" + "\n" + note) · Message · Source
 *
 * Only used when SHEETS_SYNC_ENABLED=true. Until then contact.php keeps
 * writing the row itself (lead.automation.sheetsStatus = 'legacy'), so a
 * row is never written twice.
 */
import { env } from '../config/environment.js'

export class SheetsError extends Error {
  constructor(message, { status } = {}) {
    super(message)
    this.name = 'SheetsError'
    this.status = status
  }
}

// "8 Dec 2026, 6:05 pm" in India time — PHP's 'j M Y, g:i a' in contact.php
export function sheetTime(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })
      .formatToParts(new Date(date))
      .map((p) => [p.type, p.value]),
  )
  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute} ${parts.dayPeriod.toLowerCase()}`
}

// [[heading, value], …] — the same columns, in the same order, as contact.php
export function sheetColumns(lead) {
  const columns = [
    ['Submitted at', sheetTime(lead.submittedAt)],
    ['Name', lead.name],
    ['Email', lead.email],
    ['Mobile', lead.phone],
  ]
  for (const section of lead.reportSections ?? []) {
    for (const cells of section.rows ?? []) {
      const value = (cells[1] ?? '') !== '' ? cells[1] : '—'
      columns.push([cells[0], [value, cells[2] ?? ''].filter(Boolean).join('\n')])
    }
  }
  columns.push(['Message', lead.message ?? ''])
  columns.push(['Source', lead.source || 'contact form'])
  return columns
}

export async function appendRow(columns) {
  if (!env.GOOGLE_SHEETS_WEB_APP_URL || !env.GOOGLE_SHEETS_SECRET) throw new SheetsError('The Google Sheet is not set up (GOOGLE_SHEETS_WEB_APP_URL, GOOGLE_SHEETS_SECRET)')
  let res
  try {
    // Google answers with a redirect to the script's reply; fetch follows it as a GET, as Google expects
    res = await fetch(env.GOOGLE_SHEETS_WEB_APP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: env.GOOGLE_SHEETS_SECRET, columns }),
      redirect: 'follow',
      signal: AbortSignal.timeout(20_000),
    })
  } catch (err) {
    throw new SheetsError(err?.name === 'TimeoutError' ? 'The Google Sheet did not answer within 20 seconds' : `Could not reach the Google Sheet: ${err?.message ?? err}`)
  }
  const raw = await res.text()
  let data = null
  try {
    data = JSON.parse(raw)
  } catch {
    // A Google sign-in or error page instead of the script's JSON
  }
  if (!res.ok || !data?.ok) {
    throw new SheetsError(`Apps Script (${res.status}): ${data ? data.error || 'row not saved' : 'no JSON reply — is the web app deployed with "Who has access: Anyone"?'}`, { status: res.status })
  }
}

export const appendLead = (lead) => appendRow(sheetColumns(lead))
