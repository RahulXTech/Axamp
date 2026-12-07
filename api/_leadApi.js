/*
 * Hands a website lead to the lead automation backend (server/, POST /api/leads),
 * the Node twin of the forwarding in public/api/contact.php. api/contact.js calls
 * it for every valid lead; the leading "_" keeps Vercel from serving this file.
 *
 * Extra, never in the way: the email and Google Sheet work as before, the
 * visitor's answer doesn't wait for it, and it is skipped unless both are set:
 *   LEADS_API_URL   the backend's address, e.g. https://api.axamp.com
 *                   (https only; http is allowed to localhost for local testing)
 *   LEADS_API_KEY   the backend's INGEST_API_KEY
 * Server side only — not VITE_-prefixed, so never in the browser bundle.
 */
import crypto from "node:crypto";

const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i;

export function leadApiSettings(env = process.env) {
  const url = (env.LEADS_API_URL || "").trim().replace(/\/+$/, "");
  const key = (env.LEADS_API_KEY || "").trim();
  if (!url || !key) return null;
  if (!/^https:\/\//i.test(url) && !LOCAL.test(url)) {
    console.error("Lead API: LEADS_API_URL must start with https://");
    return null;
  }
  return { url, key };
}

/*
 * One POST, tried twice on a network or server error with the same
 * Idempotency-Key, so a retry can never make two leads. Never throws:
 * → true once the backend has the lead, false otherwise (and the reason is logged).
 */
export async function forwardLead(lead, settings = leadApiSettings()) {
  if (!settings) return false;
  const idempotencyKey = `node-${crypto.randomBytes(16).toString("hex")}`;
  let problem = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(`${settings.url}/api/leads`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.key}`, "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(lead),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 200 || res.status === 201) return true;
      problem = `${res.status} ${(await res.text()).slice(0, 300)}`;
      // A refusal (bad key, invalid data) won't change on a second try
      if (res.status < 500 && res.status !== 429) break;
    } catch (err) {
      problem = err?.message ?? String(err);
    }
  }
  console.error(`Lead API: ${problem}`);
  return false;
}
