/*
 * The one place that talks to Resend (POST https://api.resend.com/emails).
 * Plain fetch, no SDK. The API key only ever comes from the backend's
 * environment.
 *
 * Every send carries an Idempotency-Key: Resend sends an email for a given
 * key at most once (for 24 hours), so retrying after a timeout can never
 * produce a second email.
 *
 * Failures come back as ResendError with `kind`:
 *   temporary — worth retrying later: network, timeout, 429, 5xx, a bad key
 *               or unverified domain (fixable settings), concurrent use of a key
 *   permanent — retrying the same email can't work: invalid address or
 *               payload (400/422), or a key reused with different content
 */
const RESEND_URL = 'https://api.resend.com/emails'
const TIMEOUT_MS = 20_000

export class ResendError extends Error {
  constructor(message, { kind, status = null, body = null }) {
    super(message)
    this.name = 'ResendError'
    this.kind = kind
    this.status = status
    this.body = body
  }
  get retryable() {
    return this.kind === 'temporary'
  }
}

export function classify(status, body) {
  if (status === 429 || status >= 500) return 'temporary'
  if (status === 401 || status === 403) return 'temporary' // key or domain settings: fixable, then a retry works
  if (status === 409) return body?.name === 'invalid_idempotent_request' ? 'permanent' : 'temporary'
  return 'permanent'
}

/*
 * email: { from, to: [..], bcc?, replyTo?, subject, html, text, attachments?: [{ filename, content: Buffer, contentId? }], tags? }
 * → { id, status, body }
 */
export async function sendEmail(email, { apiKey, idempotencyKey }) {
  const payload = {
    from: email.from,
    to: email.to,
    ...(email.bcc?.length ? { bcc: email.bcc } : {}),
    ...(email.replyTo ? { reply_to: email.replyTo } : {}),
    subject: email.subject,
    html: email.html,
    text: email.text,
    attachments: (email.attachments ?? []).map((a) => ({
      filename: a.filename,
      content: Buffer.from(a.content).toString('base64'),
      ...(a.contentId ? { content_id: a.contentId } : {}),
    })),
    ...(email.tags?.length ? { tags: email.tags } : {}),
  }

  let res
  try {
    res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
        'User-Agent': 'axamp-lead-backend',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (err) {
    const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError'
    throw new ResendError(timeout ? `Resend did not answer within ${TIMEOUT_MS / 1000}s` : `Could not reach Resend: ${err?.cause?.code ?? err?.message}`, { kind: 'temporary' })
  }

  const raw = await res.text()
  let body
  try {
    body = raw ? JSON.parse(raw) : null
  } catch {
    body = { raw: raw.slice(0, 500) }
  }

  if (res.ok && body?.id) return { id: body.id, status: res.status, body }
  if (res.ok) throw new ResendError('Resend accepted the request but returned no email id', { kind: 'temporary', status: res.status, body })
  throw new ResendError(`Resend ${res.status}: ${body?.message ?? body?.name ?? 'error'}`, { kind: classify(res.status, body), status: res.status, body })
}
