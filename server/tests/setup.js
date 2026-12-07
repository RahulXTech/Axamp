// Runs before every test file: no test can reach the internet (so never Resend or Google).
// Only data: URLs pass (the PDF engine loads its layout code from one; nothing leaves the machine).
// A test that needs Resend installs a fake for api.resend.com (tests/email.test.js).
const realFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = String(input?.url ?? input)
  if (url.startsWith('data:')) return realFetch(input, init)
  throw new Error(`Network is disabled in tests (tried ${url})`)
}
