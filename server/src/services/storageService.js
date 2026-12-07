/*
 * Private storage for generated PDFs — a folder on the server's own disk
 * (REPORT_STORAGE_PATH), outside anything the web server serves.
 *
 * Files are addressed by a `key` like "2026/12/AXL-000123-3f2a9c1b7d4e.pdf";
 * MongoDB stores { driver: 'local', key }, never a full server path, and the
 * key never reaches a customer — PDFs are only handed out through the
 * authorised download API. Another driver (S3, R2 …) can replace this one
 * later with the same three functions.
 */
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'

import { env, paths } from '../config/environment.js'

export const STORAGE_DRIVER = 'local'
const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9_\-/.]{0,200}$/

export const storageRoot = () => path.resolve(paths.serverRoot, env.REPORT_STORAGE_PATH)

// The full path for a key — refusing anything that could step outside the storage folder
function resolveKey(key) {
  if (typeof key !== 'string' || !KEY_RE.test(key) || key.split('/').some((p) => p === '..' || p === '.' || p === '')) {
    throw new Error('Invalid storage key')
  }
  const root = storageRoot()
  const full = path.resolve(root, key)
  if (!full.startsWith(root + path.sep)) throw new Error('Invalid storage key')
  return full
}

// "2026/12/AXL-000123-3f2a9c1b7d4e.pdf" — by month, with part of the file's hash so versions never collide
export function reportKey(leadId, sha256, date = new Date()) {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  return `${y}/${m}/${leadId}-${sha256.slice(0, 12)}.pdf`
}

// Writes to a temporary file first, then renames: a crash never leaves half a PDF under the real name
export async function saveFile(key, buffer) {
  const full = resolveKey(key)
  await fsp.mkdir(path.dirname(full), { recursive: true })
  const tmp = `${full}.${crypto.randomBytes(6).toString('hex')}.tmp`
  await fsp.writeFile(tmp, buffer, { mode: 0o600 })
  await fsp.rename(tmp, full)
  return { driver: STORAGE_DRIVER, key }
}

export async function fileInfo(key) {
  try {
    const stat = await fsp.stat(resolveKey(key))
    return stat.isFile() ? { size: stat.size } : null
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
}

export const openFile = (key) => fs.createReadStream(resolveKey(key))

export const readFile = (key) => fsp.readFile(resolveKey(key))
