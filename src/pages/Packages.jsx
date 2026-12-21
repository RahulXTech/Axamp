import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, Check, ChevronDown } from 'lucide-react'

import { inr, planById } from '../data/packages'
import { faqs, services } from '../data/packageCards'
import { whatsappLink } from '../data/site'
import { useGo } from '../lib/nav'
import { requestScrollRefresh } from '../lib/scroll'

/* ------------------------------------------------------------------
   Pick a service → its cards, then the tables comparing them. All the
   content is in data/packageCards.js.

   Kept light for low-end phones: no scroll animations, blurs or
   animation library, only the picked service is on the page, and
   "View details" is a plain <details>.
------------------------------------------------------------------ */

// Colours by place in the row: coral, cyan, gold
const TONES = [
  { '--a': '#ffb98c', '--tint': '#3a2119', '--mid': '#1f171b', '--head': '#43291f', '--head-2': '#221819' },
  { '--a': '#93efff', '--tint': '#17344a', '--mid': '#10243a', '--head': '#1a3c50', '--head-2': '#132536' },
  { '--a': '#ffdb7d', '--tint': '#33270f', '--mid': '#1a1916', '--head': '#352815', '--head-2': '#2d2212' },
]

const DISPLAY = 'font-[family-name:var(--font-display)]'
const PAD = 'px-[var(--gutter)] min-[1024px]:px-[clamp(24px,3vw,56px)]'

function Heading({ as: Tag = 'h2', title: [first, second], className = '' }) {
  return (
    <Tag className={`${DISPLAY} text-center font-[800] leading-[1.1] tracking-[-0.04em] text-white text-balance ${className}`}>
      {first} <span className="text-[#93f3f5]">{second}</span>
    </Tag>
  )
}

/* ── Service buttons ────────────────────────────────────────────── */

function ServiceTabs({ active, onPick }) {
  const tabs = useRef([])

  const onKeyDown = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const i = (services.findIndex((s) => s.id === active) + step + services.length) % services.length
    onPick(services[i].id)
    tabs.current[i].focus()
  }

  return (
    <div role="tablist" aria-label="Choose a service" onKeyDown={onKeyDown} className="mx-auto flex w-fit max-w-full rounded-full border border-white/[0.18] bg-[#070b1a] p-1.5">
      {services.map((s, i) => {
        const on = s.id === active
        return (
          <button
            key={s.id}
            ref={(el) => { tabs.current[i] = el }}
            type="button"
            role="tab"
            id={`tab-${s.id}`}
            aria-selected={on}
            aria-controls="service-panel"
            tabIndex={on ? 0 : -1}
            onClick={() => onPick(s.id)}
            className={`min-h-[52px] whitespace-nowrap rounded-full px-8 text-[17px] font-semibold transition-colors duration-200 max-[640px]:min-h-12 max-[640px]:px-5 max-[640px]:text-[15px] ${
              on ? 'bg-[linear-gradient(120deg,#fff,#83eaec)] text-[#070b1a] shadow-[0_0_28px_-4px_rgba(131,234,236,0.55)]' : 'text-[#cdd6ee] hover:text-white'
            }`}
          >
            {s.label}
          </button>
        )
      })}
    </div>
  )
}

/* ── Cards ──────────────────────────────────────────────────────── */

// The services marked `mark` for card `i` in its section's table
const rowsWith = (rows, i, mark) => rows.filter((r) => r[i + 1] === mark).map((r) => r[0])

const enquiry = (service, plan) =>
  `Hi AXAMP, I'm interested in the ${plan.name} package (${service.label}${plan.fee ? `, ${inr(plan.fee)}/month + GST` : ''}). Can we talk?`

function DetailNote({ title, children }) {
  return (
    <p>
      <b className="font-semibold text-white">{title}: </b>
      {children}
    </p>
  )
}

function Details({ card, plan, rows, index }) {
  const no = rowsWith(rows, index, 0)
  const confirm = rowsWith(rows, index, '?')
  const direct = [card.adSpend && 'ad spend', card.whatsapp && 'WhatsApp messaging charges'].filter(Boolean).join(' and ')

  return (
    <details className="group mt-7" onToggle={requestScrollRefresh}>
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2.5 text-[17px] font-semibold text-[var(--a)] [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="h-0 w-0 border-y-[6px] border-l-[10px] border-y-transparent border-l-current transition-transform duration-200 group-open:rotate-90" />
        <span className="group-open:hidden">View details</span>
        <span className="hidden group-open:inline">Hide details</span>
        <span className="sr-only"> of {plan.name}</span>
      </summary>

      <div className="flex flex-col gap-6 pb-2 pt-4">
        {card.details.map(([title, items]) => (
          <div key={title}>
            <h4 className="m-0 text-[12.5px] font-semibold uppercase tracking-[0.1em] text-[var(--a)]">{title}</h4>
            <ul className="m-0 mt-3 flex list-none flex-col gap-3 p-0">
              {items.map(([name, text]) => (
                <li key={name} className="text-[14.5px] leading-[1.5] text-[#b3bdd6]">
                  <b className="block font-semibold text-white">{name}</b>
                  {text}
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div className="flex flex-col gap-2.5 border-t border-white/[0.14] pt-5 text-[14px] leading-[1.5] text-[#b3bdd6]">
          {confirm.length > 0 && <DetailNote title="Confirmed with you before we start">{confirm.join(', ')}</DetailNote>}
          {no.length > 0 && <DetailNote title="Not included">{no.join(', ')}</DetailNote>}
          {direct && <DetailNote title="You pay the platform directly">{direct}</DetailNote>}
          <DetailNote title="GST">18% extra</DetailNote>
          {card.footnote && <p className="text-[13px]">{card.footnote}</p>}
        </div>
      </div>
    </details>
  )
}

function PackageCard({ card, index, rows, service }) {
  const plan = planById[card.id]
  return (
    <li
      style={TONES[index]}
      className="flex flex-col rounded-[32px] border border-[var(--a)] bg-[linear-gradient(150deg,var(--tint),var(--mid)_48%,#0a0f1d)] p-7 max-[640px]:rounded-[26px] max-[640px]:p-5"
    >
      <p className="text-[16px] text-[#b3bdd6]">{card.goal}</p>
      <h3 className={`${DISPLAY} m-0 mt-3 text-[clamp(1.45rem,2vw,1.7rem)] font-[700] leading-[1.2] tracking-[-0.03em] text-[var(--a)]`}>{plan.name}</h3>

      {/* Same height with or without a price, so the row stays lined up */}
      <div className="mt-4 flex min-h-[74px] flex-col justify-end">
        <p className={`${DISPLAY} font-[800] leading-[1.15] tracking-[-0.02em] text-white ${plan.fee ? 'text-[clamp(2.1rem,3vw,2.5rem)]' : 'text-[1.7rem]'}`}>
          {plan.fee ? inr(plan.fee) : 'Price on request'}
        </p>
        <p className="mt-1 text-[16px] text-[#b3bdd6]">{plan.fee ? 'per month' : 'quoted for your project'}</p>
      </div>

      <p className="mt-6 border-t border-white/[0.16] pt-6 text-[17px] leading-[1.6] text-[#b3bdd6] min-[900px]:min-h-[80px]">{card.text}</p>

      <div className="mt-5 rounded-[16px] bg-white/[0.055] px-4 py-4">
        <p className="text-[12px] font-medium uppercase tracking-[0.1em] text-[var(--a)]">How we measure it</p>
        <p className="mt-1.5 text-[16.5px] leading-[1.5] text-white">{card.measure}</p>
      </div>

      <ul aria-label="Key points" className="m-0 mt-6 flex list-none flex-col gap-2.5 p-0">
        {card.points.map((point) => (
          <li key={point} className="flex items-start gap-2.5 text-[15.5px] leading-[1.45] text-white">
            <Check size={17} strokeWidth={3} className="mt-[3px] shrink-0 text-[var(--a)]" aria-hidden="true" />
            {point}
          </li>
        ))}
      </ul>

      <Details card={card} plan={plan} rows={rows} index={index} />

      <div className="mt-auto pt-6">
        <a
          href={whatsappLink(enquiry(service, plan))}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-14 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[linear-gradient(120deg,#fff_10%,var(--a))] px-2 text-[17px] min-[900px]:max-[1023px]:text-[15.5px] font-semibold text-[#0a0f1d] transition-[filter] duration-200 hover:brightness-110"
        >
          Get Quotation
          <ArrowUpRight size={17} strokeWidth={2.4} aria-hidden="true" />
          <span className="sr-only"> for {plan.name} on WhatsApp</span>
        </a>
      </div>
    </li>
  )
}

function CardRow({ section, service }) {
  return (
    <section id={section.id} aria-label={section.compare} className="scroll-mt-24">
      {section.title && <Heading title={section.title} className="mb-8 text-[clamp(1.8rem,3.4vw,2.6rem)] max-[640px]:mb-6" />}
      {/* Equal heights, until one is opened: then the others keep their own */}
      <ul className="m-0 grid list-none grid-cols-1 gap-5 p-0 min-[900px]:grid-cols-3 min-[900px]:has-[details[open]]:items-start">
        {section.cards.map((card, i) => (
          <PackageCard key={card.id} card={card} index={i} rows={section.rows} service={service} />
        ))}
      </ul>
    </section>
  )
}

/* ── Comparison table ───────────────────────────────────────────── */

function Mark({ value }) {
  if (value === '?') return <span className="text-[14px] font-semibold text-[#ffd98a]">Confirm</span>
  return (
    <>
      {value ? (
        <span aria-hidden="true" className="mx-auto grid h-8 w-8 place-items-center rounded-full bg-[color-mix(in_srgb,var(--a)_18%,transparent)] text-[var(--a)]">
          <Check size={18} strokeWidth={3} />
        </span>
      ) : (
        <span aria-hidden="true" className="mx-auto block h-[2px] w-4 rounded-full bg-[#6f7b99]" />
      )}
      <span className="sr-only">{value ? 'Included' : 'Not included'}</span>
    </>
  )
}

// On phones each service's name sits on its own line above its three marks, so
// the columns stay wide enough to read. The roles keep it a table for screen
// readers, which lose it once the rows are a grid.
function Comparison({ section }) {
  return (
    <section aria-label={`${section.compare} comparison`}>
      <Heading title={['Compare', section.compare.toLowerCase()]} className="mb-8 text-[clamp(1.8rem,3.4vw,2.6rem)] max-[640px]:mb-6" />
      <div className="overflow-hidden rounded-[28px] border border-white/[0.2] bg-[#0c1223] max-[640px]:rounded-[22px]">
        <table role="table" className="w-full table-fixed border-collapse text-center max-[640px]:block">
          <thead role="rowgroup" className="max-[640px]:block">
            <tr role="row" className="max-[640px]:grid max-[640px]:grid-cols-3">
              <th role="columnheader" scope="col" className={`${DISPLAY} w-[31%] bg-[#162139] px-8 py-7 text-left align-middle text-[clamp(1.3rem,2vw,1.65rem)] font-bold tracking-[-0.01em] text-white max-[640px]:sr-only`}>
                Services
              </th>
              {section.cards.map((card, i) => {
                const plan = planById[card.id]
                return (
                  <th
                    key={card.id}
                    role="columnheader"
                    scope="col"
                    style={TONES[i]}
                    className="border-l border-white/[0.08] bg-[linear-gradient(135deg,var(--head),var(--head-2))] px-2 py-7 align-middle font-normal max-[640px]:flex max-[640px]:flex-col max-[640px]:justify-between max-[640px]:px-1.5 max-[640px]:py-4 max-[640px]:first-of-type:border-l-0"
                  >
                    <span className="block text-[clamp(1.1rem,1.75vw,1.5rem)] font-semibold leading-[1.25] text-[var(--a)] max-[640px]:text-[14px]">{plan.name}</span>
                    <span className="block">
                      <span className={`${DISPLAY} mt-2 block font-[800] leading-[1.2] tracking-[-0.02em] text-white ${plan.fee ? 'text-[clamp(1.15rem,1.8vw,1.6rem)] max-[640px]:text-[clamp(0.95rem,4.5vw,1.25rem)]' : 'text-[clamp(1rem,1.4vw,1.2rem)] max-[640px]:text-[14px]'}`}>
                        {plan.fee ? inr(plan.fee) : 'Price on request'}
                      </span>
                      {plan.fee && <span className="mt-1 block text-[15px] text-[#b3bdd6] max-[640px]:text-[13px]">per month</span>}
                    </span>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody role="rowgroup" className="max-[640px]:block">
            {section.rows.map(([name, ...marks]) => (
              <tr role="row" key={name} className="border-t border-white/[0.09] max-[640px]:grid max-[640px]:grid-cols-3 max-[640px]:pb-3 max-[640px]:pt-2.5">
                <th role="rowheader" scope="row" className="px-8 py-2.5 text-left text-[17px] font-medium leading-[1.4] text-white max-[640px]:col-span-3 max-[640px]:px-3 max-[640px]:pb-1.5 max-[640px]:pt-0 max-[640px]:text-center max-[640px]:text-[16px]">
                  {name}
                </th>
                {marks.map((value, i) => (
                  <td
                    role="cell"
                    key={section.cards[i].id}
                    style={TONES[i]}
                    className="border-l border-white/[0.06] bg-[color-mix(in_srgb,var(--a)_4%,transparent)] px-1 py-2.5 align-middle max-[640px]:grid max-[640px]:min-h-8 max-[640px]:place-items-center max-[640px]:border-l-0 max-[640px]:bg-transparent max-[640px]:p-0"
                  >
                    <Mark value={value} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/* ── Page ───────────────────────────────────────────────────────── */

export default function Packages() {
  const go = useGo()
  const [active, setActive] = useState(services[0].id)
  const service = services.find((s) => s.id === active)

  // The page's height changes with the service; the footer's slide-ins need re-measuring
  useEffect(requestScrollRefresh, [active])

  return (
    <div className="bg-[radial-gradient(70%_900px_at_50%_0,#17223f,transparent),#080d1d]">
      <div className={`pb-[clamp(64px,10vh,110px)] pt-[clamp(112px,15vh,140px)] max-[640px]:pt-[104px] ${PAD}`}>
        <div className="mx-auto max-w-[1320px]">
          <Heading as="h1" title={['Choose a', 'service']} className="mb-6 text-[clamp(2.1rem,4.6vw,3.6rem)]" />
          <ServiceTabs active={active} onPick={setActive} />

          <div key={active} role="tabpanel" id="service-panel" aria-labelledby={`tab-${active}`} className="svc-fade">
            <p className="mx-auto mb-7 mt-5 max-w-[800px] text-center text-[18px] leading-[1.5] text-[#b3bdd6] text-balance max-[640px]:text-[15.5px]">{service.text}</p>

            <div className="flex flex-col gap-[clamp(56px,9vh,96px)]">
              {service.sections.map((s) => <CardRow key={s.id} section={s} service={service} />)}
              {service.sections.map((s) => <Comparison key={s.id} section={s} />)}
            </div>
          </div>

          <p className="mt-6 text-center text-[14px] leading-[1.5] text-[#97a3c0]">
            Prices are before 18% GST. Ad spend and WhatsApp messaging charges are paid directly by you to the platforms.
          </p>
        </div>
      </div>

      <section className={`pb-[clamp(64px,10vh,110px)] ${PAD}`}>
        <div className="mx-auto max-w-[860px]">
          <Heading title={['Good to', 'know']} className="mb-8 text-[clamp(1.8rem,3.4vw,2.6rem)]" />
          <div className="flex flex-col gap-2.5">
            {faqs.map(([q, a]) => (
              <details key={q} onToggle={requestScrollRefresh} className="group rounded-[20px] border border-white/[0.1] bg-white/[0.03] open:border-[rgba(147,239,255,0.35)]">
                <summary className={`flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-[15.5px] font-[700] text-white [&::-webkit-details-marker]:hidden ${DISPLAY}`}>
                  {q}
                  <ChevronDown size={18} className="shrink-0 text-white/50 transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="px-5 pb-5 text-[15px] leading-[1.65] text-[#b3bdd6]">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className={`pb-[clamp(80px,12vh,130px)] max-[640px]:pb-12 ${PAD}`}>
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-6 rounded-[28px] border border-white/[0.16] bg-[linear-gradient(120deg,#17344a,#0c1223_60%)] px-8 py-9 max-[640px]:px-6">
          <div>
            <h2 className={`${DISPLAY} text-[clamp(1.4rem,2.4vw,1.9rem)] font-[800] leading-[1.2] tracking-[-0.03em] text-white`}>Not sure what you need?</h2>
            <p className="mt-2 text-[15.5px] leading-[1.5] text-[#b3bdd6]">Answer a few questions and see your ad budget and where your leads are lost.</p>
          </div>
          <a
            href="/free-audit"
            onClick={(e) => {
              e.preventDefault()
              go('/free-audit')
            }}
            className="inline-flex min-h-[52px] items-center gap-2 rounded-full bg-[linear-gradient(120deg,#fff_10%,#93efff)] px-6 text-[16px] font-semibold text-[#0a0f1d] transition-[filter] duration-200 hover:brightness-110"
          >
            Get your free audit
            <ArrowRight size={17} aria-hidden="true" />
          </a>
        </div>
      </section>
    </div>
  )
}
