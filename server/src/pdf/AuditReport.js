/*
 * The Lead Leakage Audit PDF — four A4 pages laid out after the approved
 * sample (Rise Realty.pdf): cover with the numbers, two pages of stage-by-
 * stage reasons, and the root cause with the next step.
 *
 * Drawn with @react-pdf/renderer (no browser needed), written with `htm`
 * tagged templates so the server needs no JSX build step.
 * Every <Page> must fit on one A4 sheet: content that doesn't fit would
 * spill onto an extra page, and the tests check there are exactly four
 * and that nothing reaches a page's footer.
 *
 * Input: the view model from ./viewModel.js. Wording: ./content.js.
 */
import React from 'react'
import htm from 'htm'
import { Circle, Defs, Document, Image, LinearGradient, Page, Path, RadialGradient, Rect, Stop, Svg, Text, View } from '@react-pdf/renderer'

import { cover, header, nextStep } from './content.js'
import { assetFile } from './fonts.js'

const html = htm.bind(React.createElement)

// A4 in points
const PAGE_W = 595.28
const PAGE_H = 841.89
const MARGIN = 34
const CONTENT_W = PAGE_W - MARGIN * 2

// Colours measured from the sample
export const C = {
  page: '#0b1229',
  card: '#121b3e',
  cardDeep: '#0e1634',
  line: '#243160',
  text: '#e9edf9',
  muted: '#97a1c2',
  faint: '#5d688c',
  cyan: '#4ef0ff',
  red: '#ff6a6a',
  redText: '#ff6b6b',
  amber: '#ffc757',
  amberText: '#f3d48a',
  blue: '#3a4ea7',
  track: '#252f4e',
  ink: '#07202a', // dark text on cyan
  white: '#ffffff',
}
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}

const F = {
  display: { fontFamily: 'Poppins', fontWeight: 700 },
  heading: { fontFamily: 'Poppins', fontWeight: 600 },
  body: { fontFamily: 'Inter', fontWeight: 400 },
  medium: { fontFamily: 'Inter', fontWeight: 500 },
  strong: { fontFamily: 'Inter', fontWeight: 600 },
  bold: { fontFamily: 'Inter', fontWeight: 700 },
}

// Small spaced-out capitals ("S T A G E  1 · …")
const eyebrow = (color = C.cyan, size = 7.9) => ({ ...F.strong, fontSize: size, letterSpacing: 1.8, color })

/* ── Page frame ────────────────────────────────────────────────────── */

function Background() {
  return html`
    <${View} fixed style=${{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
    <${Svg} width=${PAGE_W} height=${PAGE_H}>
      <${Defs}>
        <${LinearGradient} id="bg" x1="0" y1="0" x2="0.35" y2="1">
          <${Stop} offset="0" stopColor="#111c45" />
          <${Stop} offset="0.55" stopColor="#0b1331" />
          <${Stop} offset="1" stopColor="#070b1f" />
        </${LinearGradient}>
        <${RadialGradient} id="glow" cx="0.5" cy="0.5" r="0.5">
          <${Stop} offset="0" stopColor=${C.cyan} stopOpacity="0.07" />
          <${Stop} offset="1" stopColor=${C.cyan} stopOpacity="0" />
        </${RadialGradient}>
      </${Defs}>
      <${Rect} x="0" y="0" width=${PAGE_W} height=${PAGE_H} fill="url(#bg)" />
      <${Circle} cx=${PAGE_W - 60} cy="10" r="260" fill="url(#glow)" />
    </${Svg}>
    </${View}>`
}

function Header({ label }) {
  return html`<${View}>
    <${View} style=${{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <${Image} src=${assetFile('axamp-logo.png')} style=${{ width: 106, height: 28.4 }} />
      <${Text} style=${eyebrow(C.cyan, 7.9)}>${label}</${Text}>
    </${View}>
    <${View} style=${{ marginTop: 10, borderBottomWidth: 0.75, borderBottomColor: rgba('#5d688c', 0.35) }} />
  </${View}>`
}

function Footer({ page, total, leadId }) {
  return html`
    <${View} fixed style=${{ position: 'absolute', left: MARGIN, right: MARGIN, bottom: 16 }}>
      <${View} style=${{ borderTopWidth: 0.75, borderTopColor: rgba('#5d688c', 0.35), paddingTop: 8, flexDirection: 'row', alignItems: 'center' }}>
        <${Image} src=${assetFile('axamp-mark-sm.png')} style=${{ width: 11.3, height: 11 }} />
        <${Text} style=${{ ...F.body, fontSize: 7.1, color: C.faint, marginLeft: 7 }}>AXAMP Private Limited · axamp.com</${Text}>
        <${Text} style=${{ ...F.body, fontSize: 7.1, color: C.faint, marginLeft: 'auto' }}>
          Report ${leadId}   ·   ${String(page).padStart(2, '0')} / ${String(total).padStart(2, '0')}
        </${Text}>
      </${View}>
    </${View}>`
}

function Sheet({ label, page, total, leadId, watermark, children }) {
  return html`
    <${Page} size="A4" style=${{ backgroundColor: C.page, color: C.text, ...F.body }}>
      <${Background} />
      ${watermark &&
      html`<${Image} src=${assetFile('axamp-mark.png')} style=${{ position: 'absolute', right: -70, bottom: 30, width: 330, height: 322, opacity: 0.045 }} />`}
      <${View} style=${{ paddingTop: 32, paddingHorizontal: MARGIN }}>
        <${Header} label=${label} />
        ${children}
      </${View}>
      <${Footer} page=${page} total=${total} leadId=${leadId} />
    </${Page}>`
}

/* ── Page 1: the numbers ───────────────────────────────────────────── */

function Ring({ value }) {
  const size = 76
  const r = 30
  const c = size / 2
  const f = Math.max(0, Math.min(1, value / 100))
  const a = -Math.PI / 2 + f * 2 * Math.PI
  const x = c + r * Math.cos(a)
  const y = c + r * Math.sin(a)
  const arc = f >= 1 ? null : `M ${c} ${c - r} A ${r} ${r} 0 ${f > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}`
  return html`
    <${View} style=${{ width: size, height: size }}>
      <${Svg} width=${size} height=${size}>
        <${Circle} cx=${c} cy=${c} r=${r} stroke=${C.track} strokeWidth="8" fill="none" />
        ${f >= 1
          ? html`<${Circle} cx=${c} cy=${c} r=${r} stroke=${C.cyan} strokeWidth="8" fill="none" />`
          : f > 0 && html`<${Path} d=${arc} stroke=${C.cyan} strokeWidth="8" strokeLinecap="round" fill="none" />`}
      </${Svg}>
      <${View} style=${{ position: 'absolute', top: 0, left: 0, width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <${Text} style=${{ ...F.display, fontSize: 22, color: C.text, lineHeight: 1 }}>${value}</${Text}>
        <${Text} style=${{ ...F.body, fontSize: 6.8, color: C.faint, marginTop: 2 }}>of 100</${Text}>
      </${View}>
    </${View}>`
}

function Cover({ v }) {
  return html`<${View}>
    <${Text} style=${{ ...eyebrow(), marginTop: 13 }}>${cover.eyebrow}</${Text}>
    <${View} style=${{ marginTop: 6 }}>
      <${Text} style=${{ ...F.display, fontSize: 24.8, lineHeight: 1.15, color: C.text }}>${cover.title[0]}</${Text}>
      <${Text} style=${{ ...F.display, fontSize: 24.8, lineHeight: 1.15, color: C.cyan }}>${cover.title[1]}</${Text}>
    </${View}>
    <${Text} style=${{ ...F.body, fontSize: 9.8, color: C.muted, marginTop: 10 }}>
      Prepared for${' '}
      <${Text} style=${{ ...F.heading, color: C.text }}>${v.preparedFor || 'you'}</${Text}>
      ${' '}·${' '}${v.date}
    </${Text}>

    <${View} style=${{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 12, marginRight: -6 }}>
      ${v.chips.map(
        (c) => html`
          <${View} key=${c.label} style=${{ paddingVertical: 4.5, paddingHorizontal: 9.5, borderRadius: 11, borderWidth: 0.75, borderColor: rgba('#5d688c', 0.45), backgroundColor: rgba('#ffffff', 0.03), marginRight: 6, marginBottom: 6 }}>
            <${Text} style=${{ ...F.body, fontSize: 8.2, color: C.muted }}>
              ${c.label}${' '}<${Text} style=${{ ...F.strong, color: C.text }}>${c.value}</${Text}>${c.extra ? ` ${c.extra}` : ''}
            </${Text}>
          </${View}>`,
      )}
    </${View}>

    <${View} style=${{ marginTop: 8, flexDirection: 'row', alignItems: 'center', paddingVertical: 13, paddingHorizontal: 16, borderRadius: 12, borderWidth: 0.75, borderColor: rgba(C.cyan, 0.22), backgroundColor: rgba('#15204a', 0.75) }}>
      <${Ring} value=${v.visits100} />
      <${View} style=${{ flex: 1, marginLeft: 22 }}>
        <${Text} style=${{ ...F.heading, fontSize: 13.4, lineHeight: 1.35, color: C.text }}>
          Out of every 100 leads, only <${Text} style=${{ color: C.cyan }}>${v.visits100}</${Text}> reach your site.
        </${Text}>
        <${Text} style=${{ ...F.heading, fontSize: 13.4, lineHeight: 1.35, color: C.text }}>${v.leak100} leak out on the way.</${Text}>
        <${Text} style=${{ ...F.body, fontSize: 8.6, lineHeight: 1.45, color: C.muted, marginTop: 6 }}>${cover.ringNote}</${Text}>
      </${View}>
    </${View}>

    ${[v.stats.slice(0, 3), v.stats.slice(3)].map(
      (row, ri) => html`
        <${View} key=${ri} style=${{ flexDirection: 'row', marginTop: ri ? 9 : 12 }}>
          ${row.map(
            (s, i) => html`
              <${View} key=${s.label} style=${{ flex: 1, marginLeft: i ? 9 : 0, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10, borderWidth: 0.75, borderColor: s.loss ? rgba(C.red, 0.4) : C.line, backgroundColor: s.loss ? '#251a33' : C.card }}>
                <${Text} style=${{ ...F.medium, fontSize: 7.1, letterSpacing: 1.1, color: C.muted }}>${s.label}</${Text}>
                <${Text} style=${{ ...F.display, fontSize: 15.8, color: s.loss ? C.redText : C.text, marginTop: 5 }}>${s.value}</${Text}>
              </${View}>`,
          )}
        </${View}>`,
    )}

    <${View} style=${{ marginTop: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
      <${Text} style=${{ ...F.heading, fontSize: 11.2, color: C.text }}>
        Your funnel: 100 leads <${Text} style=${F.body}>→</${Text}> ${v.visits100} site visits
      </${Text}>
      <${Text} style=${{ ...F.body, fontSize: 7.1, color: C.faint }}>${v.barsNote}</${Text}>
    </${View}>
    <${View} style=${{ marginTop: 8 }}>${v.bars.map((b) => html`<${Bar} key=${b.label} bar=${b} />`)}</${View}>
    <${Text} style=${{ ...F.body, fontSize: 6.8, lineHeight: 1.45, color: C.faint, marginTop: 12 }}>${v.footnote}</${Text}>
  </${View}>`
}

const BAR_MAX = 282
function Bar({ bar }) {
  const w = Math.max(22, (bar.value / 100) * BAR_MAX)
  return html`
    <${View} style=${{ flexDirection: 'row', alignItems: 'center', height: 21, marginTop: 9 }}>
      <${Text} style=${{ ...(bar.strong ? F.strong : F.body), width: 102, textAlign: 'right', fontSize: 8.4, color: bar.strong ? C.text : C.muted }}>${bar.label}</${Text}>
      <${View} style=${{ width: BAR_MAX, marginLeft: 10 }}>
        <${View} style=${{ width: w, height: 21, borderRadius: 4, backgroundColor: bar.visits ? C.blue : C.cyan, justifyContent: 'center', paddingLeft: 8 }}>
          <${Text} style=${{ ...F.bold, fontSize: 8.6, color: bar.visits ? C.cyan : C.ink }}>${bar.value}</${Text}>
        </${View}>
      </${View}>
      ${bar.lost != null &&
      html`
        <${Text} style=${{ ...F.body, fontSize: 7.9, color: C.muted, marginLeft: 14 }}>
          <${Text} style=${{ ...F.bold, color: C.redText }}>−${bar.lost}</${Text}> ${bar.lostLabel}
        </${Text}>`}
    </${View}>`
}

/* ── Pages 2–4: stage by stage ─────────────────────────────────────── */

function DotGrid({ grid }) {
  const step = 8.4
  const dots = Array.from({ length: 100 }, (_, i) => (i < grid.gone ? C.track : i < grid.gone + grid.lost ? C.red : C.cyan))
  return html`
    <${View} style=${{ alignItems: 'center' }}>
      <${View} style=${{ padding: 7, borderRadius: 8, borderWidth: 0.75, borderColor: C.line, backgroundColor: C.page }}>
        <${Svg} width=${step * 10} height=${step * 10}>
          ${dots.map((fill, i) => html`<${Circle} key=${i} cx=${(i % 10) * step + step / 2} cy=${Math.floor(i / 10) * step + step / 2} r="3" fill=${fill} />`)}
        </${Svg}>
      </${View}>
      <${Text} style=${{ ...F.body, fontSize: 6.4, color: C.faint, marginTop: 5 }}>
        <${Text} style=${{ color: C.red }}>●</${Text}> lost here · <${Text} style=${{ color: C.cyan }}>●</${Text}> still in
      </${Text}>
    </${View}>`
}

function Pill({ tone, children }) {
  const color = tone === 'red' ? C.red : C.cyan
  return html`
    <${View} style=${{ paddingVertical: 4, paddingHorizontal: 11, borderRadius: 11, borderWidth: 0.75, borderColor: rgba(color, 0.5), backgroundColor: rgba(color, 0.08) }}>
      <${Text} style=${{ ...F.body, fontSize: 8.6, color: tone === 'red' ? C.redText : C.cyan }}>${children}</${Text}>
    </${View}>`
}

function NumberDot({ n, color, size = 14 }) {
  return html`
    <${View} style=${{ width: size, height: size, borderRadius: size / 2, borderWidth: 0.75, borderColor: rgba(color, 0.7), backgroundColor: rgba(color, 0.1), alignItems: 'center', justifyContent: 'center' }}>
      <${Text} style=${{ ...F.strong, fontSize: size * 0.5, color }}>${n}</${Text}>
    </${View}>`
}

function Reasons({ stage, accent }) {
  if (stage.layout === 'list') {
    return stage.reasons.map(
      (r, i) => html`
        <${View} key=${i} style=${{ marginTop: i ? 5.5 : 7 }}>
          <${View} style=${{ flexDirection: 'row' }}>
            <${NumberDot} n=${i + 1} color=${accent} />
            <${View} style=${{ flex: 1, marginLeft: 8 }}>
              <${Text} style=${{ ...F.heading, fontSize: 9.6, color: C.text }}>${r.title}</${Text}>
              <${Text} style=${{ ...F.body, fontSize: 8.2, lineHeight: 1.38, color: C.muted, marginTop: 1 }}>${r.text}</${Text}>
            </${View}>
          </${View}>
          ${r.research &&
          html`
            <${View} style=${{ marginTop: 5, marginLeft: 22, paddingVertical: 4.5, paddingHorizontal: 8, borderRadius: 5, borderWidth: 0.75, borderColor: rgba(C.amber, 0.5), backgroundColor: rgba(C.amber, 0.08) }}>
              <${Text} style=${{ ...F.body, fontSize: 8, lineHeight: 1.4, color: C.amberText }}>${r.research}</${Text}>
            </${View}>`}
        </${View}>`,
    )
  }
  return html`
    <${View} style=${{ flexDirection: 'row', marginTop: 7 }}>
      ${stage.reasons.map(
        (r, i) => html`
          <${View} key=${i} style=${{ flex: 1, marginLeft: i ? 16 : 0 }}>
            <${NumberDot} n=${i + 1} color=${accent} />
            <${Text} style=${{ ...F.heading, fontSize: 9.6, lineHeight: 1.25, color: C.text, marginTop: 5 }}>${r.title}</${Text}>
            <${Text} style=${{ ...F.body, fontSize: 8.2, lineHeight: 1.38, color: C.muted, marginTop: 2 }}>${r.text}</${Text}>
          </${View}>`,
      )}
    </${View}>`
}

function NeedsVsReceived({ stage }) {
  const { needed, received, headline } = stage
  return html`<${View}>
    <${Text} style=${{ ...F.heading, fontSize: 11, color: C.text, marginTop: 8 }}>
      ${headline[0]}<${Text} style=${{ color: C.redText }}>${headline[1]}</${Text}>
    </${Text}>
    <${View} style=${{ flexDirection: 'row', marginTop: 7 }}>
      <${View} style=${{ flex: 1.3, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, borderWidth: 0.75, borderColor: rgba(C.cyan, 0.35), backgroundColor: rgba(C.cyan, 0.035) }}>
        <${Text} style=${eyebrow(C.cyan, 6.8)}>${needed.title}</${Text}>
        ${needed.items.map(
          (it) => html`
            <${View} key=${it.title} style=${{ marginTop: 4.5 }}>
              <${Text} style=${{ ...F.heading, fontSize: 9.2, color: C.text }}>
                <${Text} style=${{ ...F.bold, color: C.cyan }}>✓ </${Text}>${it.title}
              </${Text}>
              <${Text} style=${{ ...F.body, fontSize: 7.5, lineHeight: 1.33, color: C.muted, marginLeft: 10, marginTop: 0.5 }}>${it.text}</${Text}>
            </${View}>`,
        )}
      </${View}>
      <${View} style=${{ width: 26, alignItems: 'center', justifyContent: 'center' }}>
        <${Text} style=${{ ...F.strong, fontSize: 7.5, color: C.faint }}>VS</${Text}>
      </${View}>
      <${View} style=${{ flex: 1, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, borderWidth: 0.75, borderColor: rgba(C.red, 0.4), backgroundColor: rgba(C.red, 0.04) }}>
        <${Text} style=${eyebrow(C.redText, 6.8)}>${received.title}</${Text}>
        ${received.items.map(
          (it) => html`
            <${View} key=${it} style=${{ flexDirection: 'row', alignItems: 'center', marginTop: 7 }}>
              <${Svg} width="7" height="7" style=${{ marginRight: 6 }}>
                <${Path} d="M1 1 L6 6 M6 1 L1 6" stroke=${C.redText} strokeWidth="1.4" strokeLinecap="round" />
              </${Svg}>
              <${Text} style=${{ ...F.body, fontSize: 9, color: C.text }}>${it}</${Text}>
            </${View}>`,
        )}
        <${Text} style=${{ ...F.body, fontSize: 8.4, lineHeight: 1.45, color: C.muted, marginTop: 9 }}>${received.note}</${Text}>
        <${View} style=${{ marginTop: 10, paddingVertical: 7, paddingHorizontal: 8, borderLeftWidth: 2, borderLeftColor: C.amber, backgroundColor: rgba(C.amber, 0.1), borderRadius: 3 }}>
          <${Text} style=${{ ...F.body, fontSize: 8.2, lineHeight: 1.45, color: C.amberText }}>
            ${received.callout[0]}<${Text} style=${F.bold}>${received.callout[1]}</${Text}>${received.callout[2]}
          </${Text}>
        </${View}>
      </${View}>
    </${View}>
  </${View}>`
}

function StageCard({ stage, first }) {
  const accent = stage.biggestGap ? C.red : C.cyan
  return html`
    <${View} style=${{ marginTop: first ? 12 : 10, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, borderWidth: 0.75, borderColor: stage.biggestGap ? rgba(C.red, 0.5) : C.line, backgroundColor: stage.biggestGap ? '#1a1838' : C.card }}>
      <${View} style=${{ flexDirection: 'row' }}>
        <${View} style=${{ flex: 1, paddingRight: 16 }}>
          <${View} style=${{ flexDirection: 'row', alignItems: 'center' }}>
            <${Text} style=${eyebrow(C.cyan, 7.9)}>${stage.eyebrow}</${Text}>
            ${stage.biggestGap &&
            html`
              <${View} style=${{ marginLeft: 8, paddingVertical: 2.5, paddingHorizontal: 7, borderRadius: 8, backgroundColor: C.red }}>
                <${Text} style=${{ ...F.bold, fontSize: 6.4, letterSpacing: 0.4, color: C.white }}>BIGGEST GAP</${Text}>
              </${View}>`}
          </${View}>
          <${Text} style=${{ ...F.heading, fontSize: 11.2, lineHeight: 1.3, color: C.text, marginTop: 5 }}>“${stage.question}”</${Text}>
          <${View} style=${{ flexDirection: 'row', alignItems: 'center', marginTop: 7 }}>
            <${Pill} tone="red">Your answer: ${stage.answer} ${stage.lost}</${Pill}>
            <${Text} style=${{ ...F.body, fontSize: 9, color: C.faint, marginHorizontal: 8 }}>→</${Text}>
            <${Pill} tone="cyan">${stage.after} ${stage.kept}</${Pill}>
          </${View}>
          ${stage.boostNote && html`<${Text} style=${{ ...F.body, fontSize: 7.4, color: C.faint, marginTop: 5 }}>${stage.boostNote}</${Text}>`}
          <${Text} style=${{ ...F.body, fontSize: 8.8, color: C.muted, marginTop: 6 }}>
            That is <${Text} style=${{ ...F.heading, fontSize: 10.2, color: C.redText }}>${stage.lostMonthText} leads</${Text}> and${' '}
            <${Text} style=${{ ...F.heading, fontSize: 10.2, color: C.redText }}>${stage.moneyMonthText}</${Text}> lost every month at this stage.
          </${Text}>
        </${View}>
        <${DotGrid} grid=${stage.grid} />
      </${View}>

      ${stage.layout === 'needs'
        ? html`<${NeedsVsReceived} stage=${stage} />`
        : html`
            <${View} style=${{ marginTop: 9, borderTopWidth: 0.75, borderTopColor: rgba('#97a1c2', 0.25), borderStyle: 'dashed', paddingTop: 8 }}>
              <${Text} style=${eyebrow(C.muted, 7.1)}>WHY THIS HAPPENS</${Text}>
              <${Reasons} stage=${stage} accent=${accent} />
            </${View}>`}
    </${View}>`
}

/* ── Page 4: the root cause and the next step ──────────────────────── */

const GAP_COLORS = { time: C.cyan, detail: C.amber, trust: C.red }

function Gaps({ v }) {
  const segments = [...v.gaps.map((g) => ({ key: g.key, value: g.value, color: GAP_COLORS[g.key] })), { key: 'visits', value: v.visits100, color: C.blue }]
  return html`<${View}>
    <${View} style=${{ marginTop: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
      <${Text} style=${{ ...F.heading, fontSize: 11.6, color: C.text }}>The real reason: 3 gaps</${Text}>
      <${Text} style=${{ ...F.body, fontSize: 7.1, color: C.faint }}>${v.gapsTotal} of every 100 leads, by gap</${Text}>
    </${View}>
    <${View} style=${{ flexDirection: 'row', height: 19, marginTop: 7, borderRadius: 4, overflow: 'hidden' }}>
      ${segments
        .filter((s) => s.value > 0)
        .map(
          (s) => html`
            <${View} key=${s.key} style=${{ width: `${s.value}%`, backgroundColor: s.color, alignItems: 'center', justifyContent: 'center' }}>
              <${Text} style=${{ ...F.bold, fontSize: 8.2, color: s.key === 'visits' ? C.cyan : C.ink }}>${s.value}</${Text}>
            </${View}>`,
        )}
    </${View}>
    <${View} style=${{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
      ${[...v.gaps.map((g) => [g.legend, GAP_COLORS[g.key]]), ['Site visits', C.blue]].map(
        ([label, color]) => html`
          <${View} key=${label} style=${{ flexDirection: 'row', alignItems: 'center' }}>
            <${View} style=${{ width: 5.5, height: 5.5, backgroundColor: color, marginRight: 4 }} />
            <${Text} style=${{ ...F.body, fontSize: 6.8, color: C.faint }}>${label}</${Text}>
          </${View}>`,
      )}
    </${View}>
    <${View} style=${{ flexDirection: 'row', marginTop: 10 }}>
      ${v.gaps.map((g, i) => {
        const color = GAP_COLORS[g.key]
        const last = i === v.gaps.length - 1
        return html`
          <${React.Fragment} key=${g.key}>
            ${i > 0 &&
            html`<${View} style=${{ width: 18, alignItems: 'center', justifyContent: 'center' }}>
              <${Text} style=${{ ...F.strong, fontSize: 10, color: C.faint }}>${last ? '=' : '+'}</${Text}>
            </${View}>`}
            <${View} style=${{ flex: 1, paddingVertical: 9, paddingHorizontal: 11, borderRadius: 10, borderWidth: 0.75, borderColor: last ? rgba(C.red, 0.45) : C.line, backgroundColor: last ? '#251a33' : C.card }}>
              <${NumberDot} n=${i + 1} color=${color} size=${17} />
              <${Text} style=${{ ...F.heading, fontSize: 11, color: C.text, marginTop: 5 }}>${g.title}</${Text}>
              <${Text} style=${{ ...F.body, fontSize: 7.9, color: C.muted, marginTop: 1 }}>
                <${Text} style=${{ ...F.bold, color: last ? C.redText : color }}>${g.value}</${Text}> of 100 leads
              </${Text}>
              <${Text} style=${{ ...F.body, fontSize: 8.2, lineHeight: 1.38, color: C.muted, marginTop: 4 }}>${g.text}</${Text}>
            </${View}>
          </${React.Fragment}>`
      })}
    </${View}>
  </${View}>`
}

function NextStep({ v }) {
  const glass = { borderRadius: 7, backgroundColor: rgba('#ffffff', 0.17) }
  return html`
    <${View} style=${{ marginTop: 12, paddingVertical: 12, paddingHorizontal: 13, borderRadius: 14, backgroundColor: '#f2616f' }}>
      <${View} style=${{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 9, backgroundColor: rgba('#8a1230', 0.32) }}>
        <${Text} style=${eyebrow(rgba('#ffffff', 0.85), 7.1)}>${nextStep.closes}</${Text}>
        <${View} style=${{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 3 }}>
          <${Text} style=${{ ...F.display, fontSize: 15.4, color: C.white }}>
            up to ${v.closes.leads} leads<${Text} style=${{ ...F.body, fontSize: 8, color: rgba('#ffffff', 0.9) }}> kept every month</${Text}>
          </${Text}>
          <${Text} style=${{ ...F.display, fontSize: 15.4, color: C.white }}>
            up to ${v.closes.money}<${Text} style=${{ ...F.body, fontSize: 8, color: rgba('#ffffff', 0.9) }}> monthly loss stopped</${Text}>
          </${Text}>
        </${View}>
      </${View}>

      <${Text} style=${{ ...eyebrow(rgba('#ffffff', 0.78), 7.1), marginTop: 9 }}>${nextStep.eyebrow}</${Text}>
      <${Text} style=${{ ...F.display, fontSize: 15.4, color: C.white, marginTop: 3 }}>${nextStep.title}</${Text}>
      <${Text} style=${{ ...F.body, fontSize: 8.6, color: rgba('#ffffff', 0.92), marginTop: 3 }}>${nextStep.text}</${Text}>

      <${View} style=${{ flexDirection: 'row', marginTop: 8 }}>
        ${nextStep.points.map(
          (p, i) => html`
            <${View} key=${i} style=${{ ...glass, flex: 1, marginLeft: i ? 8 : 0, paddingVertical: 6, paddingHorizontal: 9, flexDirection: 'row' }}>
              <${Text} style=${{ ...F.bold, fontSize: 8.2, color: C.white, marginRight: 5 }}>✓</${Text}>
              <${Text} style=${{ ...F.body, fontSize: 8, lineHeight: 1.4, color: C.white, flex: 1 }}>${p}</${Text}>
            </${View}>`,
        )}
      </${View}>

      <${View} style=${{ flexDirection: 'row', marginTop: 7 }}>
        ${[
          ['CALL / WHATSAPP', v.contact.phone, 1],
          ['EMAIL', v.contact.email, 1],
          ['WEBSITE', v.contact.website, 0.72],
        ].map(
          ([label, value, flex], i) => html`
            <${View} key=${label} style=${{ ...glass, flex, marginLeft: i ? 8 : 0, paddingVertical: 6, paddingHorizontal: 10 }}>
              <${Text} style=${eyebrow(rgba('#ffffff', 0.8), 6.4)}>${label}</${Text}>
              <${Text} style=${{ ...F.heading, fontSize: 11, color: C.white, marginTop: 2 }}>${value}</${Text}>
            </${View}>`,
        )}
      </${View}>

      <${View} style=${{ marginTop: 7, paddingVertical: 6, borderRadius: 7, backgroundColor: rgba('#8a1230', 0.32), alignItems: 'center' }}>
        <${Text} style=${{ ...F.bold, fontSize: 8.4, color: C.white }}>
          Bina fix ke har mahine ${v.monthlyLoss} ka nuksaan. Aaj hi apne 15 minute book kijiye.
        </${Text}>
      </${View}>
    </${View}>`
}

/* ── The document ──────────────────────────────────────────────────── */

export function AuditReport({ v }) {
  const total = 4
  const page = (n, label, children, watermark) =>
    html`<${Sheet} key=${n} page=${n} total=${total} label=${label} leadId=${v.leadId} watermark=${watermark}>${children}</${Sheet}>`
  const [s1, s2, s3, s4, s5] = v.stages

  return html`
    <${Document}
      title=${`Lead Leakage Audit — ${v.preparedFor || 'AXAMP'}`}
      author="AXAMP Private Limited"
      subject="Your personalised lead leakage audit"
      keywords="AXAMP, lead leakage audit, real estate marketing"
      creator="AXAMP"
      producer="AXAMP"
      language="en-IN"
    >
      ${page(1, header.page1, html`<${Cover} v=${v} />`, true)}
      ${page(2, header.stages, html`<${View}><${StageCard} stage=${s1} first /><${StageCard} stage=${s2} /></${View}>`)}
      ${page(3, header.stages, html`<${View}><${StageCard} stage=${s3} first /><${StageCard} stage=${s4} /></${View}>`)}
      ${page(4, header.last, html`<${View}><${StageCard} stage=${s5} first /><${Gaps} v=${v} /><${NextStep} v=${v} /></${View}>`)}
    </${Document}>`
}

export { CONTENT_W }
