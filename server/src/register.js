/*
 * Loaded with `node --import ./src/register.js` (see package.json).
 *
 * The lead report maths lives in the website's own files
 * (src/data/packageBuilder.js), so the backend works out exactly the same
 * numbers as the page the visitor saw. Those files import each other
 * without the ".js" extension (Vite allows that, Node does not), so this
 * resolve hook retries a failed relative import with ".js" added.
 * The website files themselves are not changed.
 */
import { register } from 'node:module'

register('./hooks/extensionless.js', import.meta.url)
