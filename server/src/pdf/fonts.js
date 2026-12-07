/*
 * The PDF's fonts — embedded (as subsets) in every PDF, so it looks the same
 * in every viewer, phone or desktop, with nothing to download.
 *   Poppins: headings and numbers (as in the sample). Has ₹ and Devanagari.
 *   Inter:   body text and symbols (→ − ✓ ✕ ●) — the website's own UI font.
 * Both are free under the SIL Open Font License (templates/pdf/fonts/OFL-*.txt).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as fontkit from 'fontkit'
import { Font } from '@react-pdf/renderer'

export const PDF_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../templates/pdf')
export const fontFile = (name) => path.join(PDF_DIR, 'fonts', `${name}.ttf`)

// Logos are handed to the renderer as bytes, read once. (Given a path, the renderer
// reads "C:\…" on Windows as a web address and tries to download it.)
const images = new Map()
export function assetFile(name) {
  if (!images.has(name)) images.set(name, { data: fs.readFileSync(path.join(PDF_DIR, 'assets', name)), format: 'png' })
  return images.get(name)
}

let registered = false

export function registerFonts() {
  if (registered) return
  registered = true
  Font.register({
    family: 'Poppins',
    fonts: [
      { src: fontFile('Poppins-Medium'), fontWeight: 500 },
      { src: fontFile('Poppins-SemiBold'), fontWeight: 600 },
      { src: fontFile('Poppins-Bold'), fontWeight: 700 },
    ],
  })
  Font.register({
    family: 'Inter',
    fonts: [
      { src: fontFile('Inter-Regular'), fontWeight: 400 },
      { src: fontFile('Inter-Medium'), fontWeight: 500 },
      { src: fontFile('Inter-SemiBold'), fontWeight: 600 },
      { src: fontFile('Inter-Bold'), fontWeight: 700 },
    ],
  })
  // Whole words only — no automatic hyphens in the middle of words
  Font.registerHyphenationCallback((word) => [word])
}

// Open a font file to ask which characters it has (cached)
const opened = new Map()
export function openFont(name) {
  if (!opened.has(name)) opened.set(name, fontkit.openSync(fontFile(name)))
  return opened.get(name)
}

// Drops characters the font can't draw (emoji, other scripts …), so a visitor's
// name can never show up as empty boxes
export function keepDrawable(text, fontName) {
  const font = openFont(fontName)
  return [...String(text)].filter((ch) => /\s/.test(ch) || font.hasGlyphForCodePoint(ch.codePointAt(0))).join('')
}
