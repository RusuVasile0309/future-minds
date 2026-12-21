"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { AlertTriangle, ArrowRight, ChevronDown, ChevronUp, RefreshCw } from "lucide-react"
import { useAnalytics } from "@/app/network/admin"
import { Pagination, usePagination } from "@/components/admin/pagination"
import { cn } from "@/lib/utils"
import type { AnalyticsOverview, ApplicationStatus, CountItem, NearCompleteCandidate } from "@fm/shared"

const STATUS_LABELS: Record<ApplicationStatus, string> = {
  draft: "Draft",
  submitted: "Trimise",
  under_review: "În evaluare",
  accepted: "Acceptate",
  waitlist: "Listă de așteptare",
  rejected: "Respinse",
}

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0)

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("ro-RO", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Bucharest",
  })
}

export function AnalyticsDashboard() {
  const { data, isLoading, error, refetch, isFetching } = useAnalytics()

  if (isLoading) return <p className="text-muted-foreground">Se calculează statisticile…</p>
  if (error || !data) return <p className="text-destructive">Nu am putut încărca statisticile.</p>

  const t = data.totals
  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <span>
          Cohorta <strong className="text-foreground">{data.cohort}</strong> · actualizat la {formatDateTime(data.generatedAt)}
        </span>
        <button
          onClick={() => refetch()}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-secondary hover:text-foreground"
        >
          <RefreshCw className={cn("size-4", isFetching && "animate-spin")} /> Reîmprospătează
        </button>
      </div>

      {/* KPI-uri */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SubmittedTodayStat daily={data.daily} />
        <Stat label="Conturi student" value={t.accounts} hint={`${t.notStarted} fără aplicație`} />
        <Stat label="Aplicații începute" value={t.started} hint={`${pct(t.started, t.accounts)}% din conturi`} />
        <Stat label="Aplicații trimise" value={t.submitted} hint={`${pct(t.submitted, t.started)}% din cele începute`} />
        <Stat label="Draft-uri" value={t.drafts} hint={`completare medie ${t.avgDraftCompletion}%`} />
        <Stat
          label="≥ 80% dar netrimise"
          value={data.nearComplete.filter((c) => c.percent >= 80).length}
          hint="vezi lista de mai jos"
          accent
        />
        <Stat
          label="Blocați de pragul de venit"
          value={t.incomeBlocked}
          hint="draft-uri care nu pot fi trimise"
        />
      </div>

      <NearCompleteSection items={data.nearComplete} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Pâlnia de înscriere" subtitle="Câți ajung la fiecare pas (procent din conturi · din pasul anterior)">
          <FunnelList items={data.funnel} />
        </Card>
        <Card title="Unde se opresc" subtitle={`% din cele ${t.drafts} draft-uri care au secțiunea completă`}>
          <BarList
            items={data.sectionCompletion.map((s) => ({ label: s.section, count: s.complete }))}
            total={t.drafts}
            showPercent
          />
        </Card>
        <Card title="Câmpuri obligatorii lipsă cel mai des" subtitle="În draft-uri — candidați pentru un email de reminder">
          <BarList items={data.topMissing} total={t.drafts} showPercent secondary={(i) => (i as { section?: string }).section} />
        </Card>
        <Card title="Distribuția completării" subtitle="Draft-uri pe intervale de completare">
          <BarList items={data.completionBuckets} total={t.drafts} showPercent />
        </Card>
      </div>

      <DailySection daily={data.daily} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Ora trimiterii" subtitle="Aplicații trimise după ora din zi (ora României) — bun pentru a alege ora unui reminder">
          <HourChart hours={data.submitHours} />
        </Card>
        <Card title="Draft-uri inactive" subtitle="Fără nicio modificare de…">
          <div className="grid grid-cols-3 gap-3">
            {data.staleDrafts.map((s) => (
              <div key={s.days} className="rounded-xl bg-secondary/50 p-4">
                <p className="text-2xl font-semibold tabular-nums">{s.count}</p>
                <p className="mt-1 text-xs text-muted-foreground">peste {s.days} zile</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            Status aplicații:{" "}
            {(Object.keys(STATUS_LABELS) as ApplicationStatus[])
              .filter((s) => data.statusCounts[s])
              .map((s) => `${STATUS_LABELS[s]} ${data.statusCounts[s]}`)
              .join(" · ") || "-"}
          </p>
        </Card>
        <Card title="Documente încărcate" subtitle="Din aplicațiile pentru care documentul se cere">
          <BarList
            items={data.documents.map((d) => ({ label: d.label, count: d.uploaded }))}
            totals={data.documents.map((d) => d.total)}
            showPercent
          />
        </Card>
        <Card title="Medii (aplicații trimise)">
          <div className="grid grid-cols-3 gap-3">
            <Mini label="Media Bac" value={data.averages.bacAverage} />
            <Mini label="Media de admitere" value={data.averages.admissionGrade} />
            <Mini label="Media facultate" value={data.averages.facultyAverage} />
          </div>
        </Card>
      </div>

      <div>
        <h2 className="font-serif text-xl font-medium">Profilul candidaților</h2>
        <p className="mt-1 text-sm text-muted-foreground">Toate cele {t.started} aplicații începute (trimise și draft-uri)</p>
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <Card title="Universitate">
            <BarList items={data.breakdowns.university} total={t.started} showPercent />
          </Card>
          <Card title="An de studiu">
            <BarList items={data.breakdowns.studyYear} total={t.started} showPercent />
          </Card>
          <div className="lg:col-span-2">
            <Card title="Universitate × an de studiu" subtitle="Cum se împart pe ani candidații de la fiecare universitate">
              <UniversityYearList items={data.breakdowns.universityByYear} />
            </Card>
          </div>
          <Card title="Facultate (top 10)">
            <BarList items={data.breakdowns.faculty} total={t.started} showPercent />
          </Card>
          <Card title="Județ (top 10)">
            <BarList items={data.breakdowns.county} total={t.started} showPercent />
          </Card>
          <Card title="Mediu">
            <BarList items={data.breakdowns.environment} total={t.started} showPercent />
          </Card>
        </div>
      </div>
    </div>
  )
}

// ── Piese ────────────────────────────────────────────────────────────────────

// „Trimise azi" din seria zilnică (ultima zi = azi, ora României), comparat cu ieri.
function SubmittedTodayStat({ daily }: { daily: AnalyticsOverview["daily"] }) {
  const today = daily.at(-1)?.submitted ?? 0
  const yesterday = daily.at(-2)?.submitted ?? 0
  const diff = today - yesterday
  const hint = diff === 0 ? "la fel ca ieri" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)} față de ieri (${yesterday})`
  return <Stat label="Trimise azi" value={today} hint={hint} />
}

// Nuanțe ale culorii primare pentru anii de studiu (anul 1 = cel mai închis).
const YEAR_SHADES = ["bg-primary", "bg-primary/70", "bg-primary/45", "bg-primary/25", "bg-muted-foreground/30"]

function UniversityYearList({ items }: { items: (CountItem & { years: CountItem[] })[] }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">Nu există date încă.</p>
  // Legenda: toți anii care apar, în ordine (Anul 1, 2, …; „Necompletat” la final).
  const yearLabels = [...new Set(items.flatMap((u) => u.years.map((y) => y.label)))].sort((a, b) =>
    a === "Necompletat" ? 1 : b === "Necompletat" ? -1 : a.localeCompare(b, "ro", { numeric: true })
  )
  const shade = (label: string) => YEAR_SHADES[Math.min(yearLabels.indexOf(label), YEAR_SHADES.length - 1)]

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {yearLabels.map((y) => (
          <span key={y} className="inline-flex items-center gap-1.5">
            <span className={cn("size-2.5 rounded-sm", shade(y))} /> {y}
          </span>
        ))}
      </div>
      <ul className="space-y-4">
        {items.map((u) => (
          <li key={u.label}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-foreground">{u.label}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{u.count}</span>
            </div>
            <div className="mt-1 flex h-2.5 gap-px overflow-hidden rounded-full bg-secondary">
              {u.years.map((y) => (
                <div
                  key={y.label}
                  title={`${u.label} · ${y.label}: ${y.count} (${pct(y.count, u.count)}%)`}
                  className={cn("h-full", shade(y.label))}
                  style={{ width: `${(y.count / u.count) * 100}%` }}
                />
              ))}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {u.years.map((y) => `${y.label}: ${y.count}`).join(" · ")}
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-6">
      <h2 className="font-serif text-lg font-medium">{title}</h2>
      {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  )
}

function Stat({ label, value, hint, accent }: { label: string; value: number | string; hint?: string; accent?: boolean }) {
  return (
    <div className={cn("rounded-2xl border bg-card p-5", accent ? "border-primary/50" : "border-border")}>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-2 text-3xl font-semibold tabular-nums text-foreground">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

function Mini({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="rounded-xl bg-secondary/50 p-4">
      <p className="text-2xl font-semibold tabular-nums">{value === null ? "-" : value.toFixed(2)}</p>
      <p className="mt-1 text-xs text-muted-foreground">{label}</p>
    </div>
  )
}

// Bare orizontale, o singură serie: lungimea = valoarea, valoarea scrisă lângă.
function BarList({
  items,
  total,
  totals,
  showPercent,
  secondary,
}: {
  items: CountItem[]
  total?: number
  totals?: number[]
  showPercent?: boolean
  secondary?: (item: CountItem) => string | undefined
}) {
  if (!items.length) return <p className="text-sm text-muted-foreground">Nu există date încă.</p>
  const max = Math.max(...items.map((i) => i.count), 1)
  return (
    <ul className="space-y-2.5">
      {items.map((item, i) => {
        const whole = totals ? totals[i] : total
        const share = whole !== undefined ? pct(item.count, whole) : null
        // Cu procente, bara arată procentul (0–100); altfel, raportul față de maxim.
        const width = showPercent && share !== null ? share : (item.count / max) * 100
        const sub = secondary?.(item)
        const tip = `${item.label}: ${item.count}${share !== null ? ` (${share}%${whole !== undefined ? ` din ${whole}` : ""})` : ""}`
        return (
          <li key={`${item.label}-${i}`} title={tip} className="group">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-foreground">
                {item.label}
                {sub ? <span className="ml-2 text-xs text-muted-foreground">{sub}</span> : null}
              </span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {item.count}
                {showPercent && share !== null ? <span className="ml-1.5 text-xs">{share}%</span> : null}
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-primary transition-opacity group-hover:opacity-80"
                style={{ width: `${Math.max(width, item.count ? 1.5 : 0)}%` }}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function FunnelList({ items }: { items: CountItem[] }) {
  const first = items[0]?.count ?? 0
  return (
    <ul className="space-y-2.5">
      {items.map((item, i) => {
        const ofFirst = pct(item.count, first)
        const ofPrev = i > 0 ? pct(item.count, items[i - 1].count) : null
        return (
          <li key={item.label} title={`${item.label}: ${item.count}`} className="group">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-foreground">{item.label}</span>
              <span className="tabular-nums text-muted-foreground">
                {item.count}
                <span className="ml-1.5 text-xs">
                  {ofFirst}%{ofPrev !== null ? ` · ${ofPrev}% din pasul anterior` : ""}
                </span>
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-primary transition-opacity group-hover:opacity-80"
                style={{ width: `${Math.max(ofFirst, item.count ? 1.5 : 0)}%` }}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

// Coloane verticale, o serie; valoarea apare la hover (title) și deasupra celei mai mari.
function Columns({ values, labels, tick }: { values: number[]; labels: string[]; tick: (i: number) => string | null }) {
  const max = Math.max(...values, 1)
  const peak = values.indexOf(Math.max(...values))
  return (
    <div>
      <div className="flex h-40 items-end gap-[2px]">
        {values.map((v, i) => (
          <div key={i} className="group relative flex h-full flex-1 items-end" title={`${labels[i]}: ${v}`}>
            {i === peak && v > 0 ? (
              <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-xs tabular-nums text-muted-foreground">{v}</span>
            ) : null}
            <div
              className="w-full rounded-t-[4px] bg-primary transition-opacity group-hover:opacity-80"
              style={{ height: `${(v / max) * 100}%`, minHeight: v ? 3 : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-[2px] border-t border-border pt-1.5">
        {values.map((_, i) => (
          <span key={i} className="flex-1 text-center text-[10px] text-muted-foreground">
            {tick(i)}
          </span>
        ))}
      </div>
    </div>
  )
}

function HourChart({ hours }: { hours: number[] }) {
  if (!hours.some(Boolean)) return <p className="text-sm text-muted-foreground">Nicio aplicație trimisă încă.</p>
  return (
    <Columns
      values={hours}
      labels={hours.map((_, h) => `${String(h).padStart(2, "0")}:00`)}
      tick={(h) => (h % 3 === 0 ? String(h) : null)}
    />
  )
}

type DailyMetric = "accounts" | "started" | "submitted"
const DAILY_METRICS: { value: DailyMetric; label: string }[] = [
  { value: "accounts", label: "Conturi noi" },
  { value: "started", label: "Aplicații începute" },
  { value: "submitted", label: "Aplicații trimise" },
]

function DailySection({ daily }: { daily: AnalyticsOverview["daily"] }) {
  const [metric, setMetric] = useState<DailyMetric>("submitted")
  const values = daily.map((d) => d[metric])
  const total = values.reduce((a, b) => a + b, 0)
  const dayLabel = (iso: string) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString("ro-RO", { day: "2-digit", month: "short" })
  return (
    <section className="rounded-2xl border border-border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg font-medium">Ultimele 30 de zile</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {total} în total · {DAILY_METRICS.find((m) => m.value === metric)!.label.toLowerCase()} pe zi
          </p>
        </div>
        <div className="flex gap-1 rounded-xl bg-secondary p-1">
          {DAILY_METRICS.map((m) => (
            <button
              key={m.value}
              onClick={() => setMetric(m.value)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                metric === m.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-8">
        <Columns
          values={values}
          labels={daily.map((d) => dayLabel(d.date))}
          tick={(i) => (i % 5 === 0 || i === daily.length - 1 ? dayLabel(daily[i].date) : null)}
        />
      </div>
    </section>
  )
}

// ── Lista principală: aproape gata, dar netrimise ────────────────────────────

// Praguri pentru lista „Aproape gata" (serverul trimite draft-urile de la 80% în sus).
const NEAR_THRESHOLDS = [80, 90, 95] as const
// Câți candidați pe pagină în lista „Aproape gata" (0 = toți).
const NEAR_PAGE_SIZES = [25, 50, 100, 0] as const

function NearCompleteSection({ items }: { items: NearCompleteCandidate[] }) {
  const [threshold, setThreshold] = useState<number>(95)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const shown = useMemo(() => items.filter((i) => i.percent >= threshold), [items, threshold])
  const { pageItems, ...pagination } = usePagination(shown, 25)

  function toggle(id: string) {
    setOpen((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <section className="rounded-2xl border border-border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-3 p-6">
        <div>
          <h2 className="font-serif text-lg font-medium">Aproape gata, dar netrimise</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Draft-uri completate în proporție de cel puțin {threshold}%, cu ce le mai lipsește. La cei de la 100%
            apare și motivul pentru care nu au putut trimite (consimțământ nebifat, valoare invalidă, venit peste prag).
          </p>
        </div>
        <div className="flex gap-1 rounded-xl bg-secondary p-1 text-sm">
          {NEAR_THRESHOLDS.map((t) => (
            <button
              key={t}
              onClick={() => setThreshold(t)}
              className={cn(
                "rounded-lg px-3 py-1.5 font-medium",
                threshold === t ? "bg-card shadow-sm" : "text-muted-foreground"
              )}
            >
              ≥ {t}% ({items.filter((i) => i.percent >= t).length})
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="border-t border-border px-6 py-8 text-center text-sm text-muted-foreground">
          Niciun candidat în această categorie.
        </p>
      ) : (
        <ul className="divide-y divide-border/60 border-t border-border">
          {pageItems.map((c) => {
            const required = c.missing.filter((m) => m.required)
            const optional = c.missing.filter((m) => !m.required)
            const expanded = open.has(c.applicationId)
            return (
              <li key={c.applicationId} className="px-6 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">{c.fullName}</p>
                    <p className="text-xs text-muted-foreground">
                      {c.email ?? "-"} · ultima modificare {formatDateTime(c.updatedAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="text-right">
                      <span className="block font-mono text-sm tabular-nums">{c.percent}%</span>
                      <span className="text-xs text-muted-foreground">
                        {c.filled}/{c.total} câmpuri
                      </span>
                    </span>
                    <Link
                      href={`/admin/candidati/${c.applicationId}`}
                      className="inline-flex items-center gap-1 text-sm font-medium text-primary"
                    >
                      Vezi <ArrowRight className="size-4" />
                    </Link>
                  </div>
                </div>

                {c.blockers.length ? (
                  <ul className="mt-3 space-y-1">
                    {c.blockers.map((b) => (
                      <li key={b} className="flex items-start gap-1.5 text-sm text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {b}
                      </li>
                    ))}
                  </ul>
                ) : null}

                {required.length ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <span className="text-xs text-muted-foreground">Obligatorii lipsă:</span>
                    {required.map((m) => (
                      <span
                        key={m.key}
                        title={m.section}
                        className="rounded-md bg-red-100 px-2 py-0.5 text-xs text-red-700 dark:bg-red-500/15 dark:text-red-400"
                      >
                        {m.label}
                      </span>
                    ))}
                  </div>
                ) : c.percent < 100 ? (
                  <p className="mt-3 text-xs text-muted-foreground">Toate câmpurile obligatorii sunt completate.</p>
                ) : null}

                {optional.length ? (
                  <button
                    onClick={() => toggle(c.applicationId)}
                    className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    {expanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                    {optional.length} opționale necompletate
                  </button>
                ) : null}
                {expanded ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {optional.map((m) => (
                      <span key={m.key} title={m.section} className="rounded-md bg-secondary px-2 py-0.5 text-xs text-muted-foreground">
                        {m.label}
                      </span>
                    ))}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}

      <Pagination {...pagination} pageSizes={NEAR_PAGE_SIZES} />

      {shown.length ? (
        <p className="border-t border-border px-6 py-3 text-sm text-muted-foreground">
          Le poți trimite un reminder din{" "}
          <Link href="/admin/utilizatori" className="font-medium text-primary underline-offset-2 hover:underline">
            Utilizatori
          </Link>{" "}
          cu filtrul „Draft” + „80% sau mai mult” și șablonul „Finalizează aplicația”.
        </p>
      ) : null}
    </section>
  )
}
