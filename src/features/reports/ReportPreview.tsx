import { formatCell, toneOfCell, totalsRow } from './format'
import type { Block, ReportDoc } from './reportTypes'

/** The report as a printable A4-style document. Also what "Print" sends to the printer. */
export function ReportPreview({ doc }: { doc: ReportDoc }) {
  return (
    <article className="report-doc mx-auto max-w-[210mm] rounded-2xl bg-white p-[12mm] text-[#14181c] shadow-[0_20px_50px_-20px_rgb(0_0_0/0.6)] print:max-w-none print:rounded-none print:p-0 print:shadow-none">
      <header className="mb-6 flex items-start justify-between gap-4 border-l-4 border-[#1f7a5a] pl-4">
        <div>
        <h1 className="text-2xl font-bold tracking-tight">{doc.title}</h1>
        <p className="mt-0.5 text-sm text-[#5f6870]">{doc.periodLabel}</p>
        <p className="mt-1 text-xs text-[#5f6870]">
          {doc.subtitle} Amounts in {doc.currency}. Generated {new Date(doc.generatedAt).toLocaleString()}.
        </p>
        </div>
        {doc.logoUrl && <img src={doc.logoUrl} alt="20 Point Fund Managers" className="h-16 w-auto shrink-0 object-contain" />}
      </header>
      {!doc.sections.length && <p className="text-sm text-[#5f6870] italic">This report has no content for the selected period and options.</p>}
      {doc.sections.map((s) => (
        <section key={s.id} className="mb-7">
          <h2 className="mb-3 border-b border-[#1f7a5a] pb-1 text-base font-semibold text-[#1f7a5a]">{s.title}</h2>
          <div className="space-y-4">
            {s.blocks.map((b, i) => (
              <BlockView key={i} b={b} currency={doc.currency} />
            ))}
          </div>
        </section>
      ))}
      <footer className="mt-8 border-t border-[#dde1e4] pt-2 text-[10px] text-[#5f6870]">20 Point · {doc.title} · {doc.periodLabel}</footer>
    </article>
  )
}

const toneClass = (t?: 'positive' | 'negative') => (t === 'positive' ? 'text-[#1f8a5b]' : t === 'negative' ? 'text-[#c0444d]' : '')

function BlockView({ b, currency }: { b: Block; currency: string }) {
  if (b.type === 'kv')
    return (
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {b.items.map((it) => (
          <div key={it.label} className="break-inside-avoid rounded-lg bg-[#f3f5f6] px-3 py-2">
            <p className="text-[10px] text-[#5f6870]">{it.label}</p>
            <p className={`text-sm font-semibold tabular-nums ${toneClass(it.tone ?? toneOfCell(it.value, it.format))}`}>{formatCell(it.value, it.format, currency)}</p>
          </div>
        ))}
      </div>
    )
  if (b.type === 'table') {
    if (!b.rows.length) return <p className="text-xs text-[#5f6870] italic">{b.emptyText ?? 'No data.'}</p>
    const totals = totalsRow(b.columns, b.rows)
    const right = (f?: string) => f && f !== 'text' && f !== 'date'
    return (
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full border-collapse text-[10.5px]">
          <thead>
            <tr>
              {b.columns.map((c) => (
                <th key={c.key} className={`bg-[#1f7a5a] px-1.5 py-1 font-semibold text-white ${right(c.format) ? 'text-right' : 'text-left'}`}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {b.rows.map((r, i) => (
              <tr key={i} className="break-inside-avoid odd:bg-white even:bg-[#f8f9fa]">
                {b.columns.map((c) => (
                  <td key={c.key} className={`border-b border-[#e3e6e8] px-1.5 py-1 align-top whitespace-pre-line tabular-nums ${right(c.format) ? 'text-right' : ''} ${toneClass(toneOfCell(r[c.key] ?? null, c.format))}`}>
                    {formatCell(r[c.key] ?? null, c.format, currency, c.pairKey ? r[c.pairKey] : undefined)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {totals && (
            <tfoot>
              <tr className="bg-[#eef1f2] font-semibold">
                {b.columns.map((c, i) => (
                  <td key={c.key} className={`px-1.5 py-1 tabular-nums ${right(c.format) ? 'text-right' : ''}`}>
                    {totals[c.key] == null ? (i === 0 ? 'Total' : '') : formatCell(totals[c.key], c.format, currency)}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    )
  }
  if (b.type === 'chart') return <SvgChart b={b} />
  if (b.type === 'text')
    return (
      <div className="space-y-3">
        {b.items.length === 0 && <p className="text-xs text-[#5f6870] italic">Nothing recorded.</p>}
        {b.items.map((it, i) => (
          <div key={i} className="break-inside-avoid">
            {it.heading && <h3 className="text-[12px] font-semibold">{it.heading}</h3>}
            <p className="text-[11.5px] leading-relaxed whitespace-pre-line text-[#373e44]">{it.body || '—'}</p>
          </div>
        ))}
      </div>
    )
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-1">
      {b.items.map((it, i) => (
        <figure key={i} className="break-inside-avoid">
          {it.url || it.dataUrl ? <img src={it.dataUrl ?? it.url} alt={it.caption} className="w-full rounded border border-[#e3e6e8]" loading="lazy" /> : <div className="grid h-32 place-items-center rounded bg-[#f3f5f6] text-xs text-[#5f6870]">Image unavailable</div>}
          <figcaption className="mt-1 text-[10.5px] text-[#5f6870]">{it.caption}</figcaption>
        </figure>
      ))}
    </div>
  )
}

function SvgChart({ b }: { b: Extract<Block, { type: 'chart' }> }) {
  const W = 640
  const H = 220
  const pad = { l: 46, r: 8, t: 22, b: 30 }
  const vals = b.values.length ? b.values : [0]
  const max = Math.max(0, ...vals)
  const min = Math.min(0, ...vals)
  const span = max - min || 1
  const pw = W - pad.l - pad.r
  const ph = H - pad.t - pad.b
  const y = (v: number) => pad.t + ph - ((v - min) / span) * ph
  const step = pw / vals.length
  const every = Math.max(1, Math.ceil(vals.length / 12))
  const fmt = (v: number) => (b.unit === 'r' ? `${v.toFixed(1)}R` : b.unit === 'money' ? v.toFixed(0) : String(Math.round(v * 10) / 10))
  return (
    <figure className="break-inside-avoid">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={b.title}>
        <text x={0} y={12} fontSize={12} fontWeight={600} fill="#14181c">
          {b.title}
        </text>
        {[0, 1, 2, 3, 4].map((i) => {
          const v = min + (span * i) / 4
          return (
            <g key={i}>
              <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="#e6eaec" />
              <text x={pad.l - 4} y={y(v) + 3} fontSize={9} textAnchor="end" fill="#5f6870">
                {fmt(v)}
              </text>
            </g>
          )
        })}
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="#9aa2a8" />
        {b.kind === 'bar'
          ? vals.map((v, i) => {
              const bw = Math.min(36, step * 0.7)
              return <rect key={i} x={pad.l + i * step + (step - bw) / 2} y={y(Math.max(0, v))} width={bw} height={Math.max(1, Math.abs(y(v) - y(0)))} rx={2} fill={b.unit === 'count' ? '#1f7a5a' : v >= 0 ? '#1f8a5b' : '#c0444d'} />
            })
          : <polyline fill="none" stroke="#1f7a5a" strokeWidth={2} points={vals.map((v, i) => `${pad.l + (i + 0.5) * step},${y(v)}`).join(' ')} />}
        {b.labels.map((l, i) =>
          i % every ? null : (
            <text key={i} x={pad.l + (i + 0.5) * step} y={H - 12} fontSize={9} textAnchor="middle" fill="#5f6870">
              {l.length > 14 ? `${l.slice(0, 13)}…` : l}
            </text>
          ),
        )}
      </svg>
    </figure>
  )
}
