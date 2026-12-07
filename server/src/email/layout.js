/*
 * The shared look of every AXAMP email: a 600px table layout with inline
 * styles (what Gmail, Outlook and Apple Mail all render), light background,
 * the navy AXAMP header, and a footer that says why the email was sent.
 *
 * Templates (./templates/*.js) fill in the body; nothing here knows about
 * leads. Every value that came from a visitor must go through esc().
 */
import { assetFile } from '../pdf/fonts.js'

export const LOGO_CID = 'axamp-logo'

// The AXAMP wordmark (cyan on transparent), sent inline with the email: no
// hosted image, nothing to break if a URL changes. Shown on the navy header.
export const logoAttachment = () => ({ filename: 'axamp-logo.png', content: assetFile('axamp-logo.png').data, contentId: LOGO_CID })

export const COLORS = {
  page: '#eef1f7',
  card: '#ffffff',
  navy: '#0b1229',
  cyan: '#4ef0ff',
  ink: '#111827',
  body: '#374151',
  muted: '#6b7280',
  line: '#e5e7eb',
  red: '#dc2626',
  whatsapp: '#1f9d55',
}

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

export const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

export const p = (html, extra = '') => `<p style="margin:0 0 16px;font:400 15px/1.6 ${FONT};color:${COLORS.body};${extra}">${html}</p>`

export const button = (href, label, color = COLORS.whatsapp) => `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px">
  <tr><td bgcolor="${color}" style="border-radius:8px">
    <a href="${esc(href)}" target="_blank" style="display:inline-block;padding:13px 24px;font:600 15px/1.2 ${FONT};color:#ffffff;text-decoration:none;border-radius:8px">${esc(label)}</a>
  </td></tr>
</table>`

// A row of up to 3 headline figures
export const stats = (items) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;border-collapse:separate;border-spacing:0">
  <tr>
    ${items
      .map(
        (s, i) => `<td class="stat" width="${Math.floor(100 / items.length)}%" valign="top" style="padding:14px 12px;background:#f8fafc;border:1px solid ${COLORS.line};${i ? 'border-left:0;' : 'border-radius:8px 0 0 8px;'}${i === items.length - 1 ? 'border-radius:0 8px 8px 0;' : ''}">
      <div style="font:600 11px/1.3 ${FONT};letter-spacing:.06em;text-transform:uppercase;color:${COLORS.muted}">${esc(s.label)}</div>
      <div style="margin-top:6px;font:700 20px/1.2 ${FONT};color:${s.alert ? COLORS.red : COLORS.ink}">${esc(s.value)}</div>
    </td>`,
      )
      .join('')}
  </tr>
</table>`

/*
 * The whole document. `preheader` is the grey preview line inbox lists show
 * after the subject; `reason` is why this person got the email.
 */
export function layout({ title, preheader, body, reason, company }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${esc(title)}</title>
<style>
  /* Phones (clients that read <style>; the rest get the 3 columns, which still fit) */
  @media only screen and (max-width: 480px) {
    .stat { display: block !important; width: auto !important; border-left: 1px solid ${COLORS.line} !important; border-radius: 8px !important; margin-bottom: 6px !important; }
    .pad { padding-left: 18px !important; padding-right: 18px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${COLORS.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLORS.page}">
  <tr><td align="center" style="padding:24px 12px">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">
      <tr><td bgcolor="${COLORS.navy}" style="padding:22px 28px;border-radius:12px 12px 0 0">
        <img src="cid:${LOGO_CID}" width="120" height="32" alt="AXAMP" style="display:block;border:0;width:120px;height:auto;font:700 22px/1 ${FONT};color:${COLORS.cyan};letter-spacing:.08em">
      </td></tr>
      <tr><td class="pad" bgcolor="${COLORS.card}" style="padding:32px 28px 12px;border-radius:0 0 12px 12px">
        ${body}
      </td></tr>
      <tr><td style="padding:20px 28px 8px;font:400 12px/1.6 ${FONT};color:${COLORS.muted}">
        ${esc(company.legalName)} · ${esc(company.address)}<br>
        <a href="https://axamp.com" style="color:${COLORS.muted}">axamp.com</a><br><br>
        ${esc(reason)}
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`
}

// For previews in a browser, where cid: images can't load
export const inlineLogoForPreview = (html) => html.replace(`cid:${LOGO_CID}`, `data:image/png;base64,${assetFile('axamp-logo.png').data.toString('base64')}`)
