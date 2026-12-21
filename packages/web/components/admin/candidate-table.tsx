"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { ArrowRight, ChevronDown, ChevronsUpDown, ChevronUp, FileDown, Loader2, Paperclip, Search, X } from "lucide-react"
import { useCandidates, useRankingResults } from "@/app/network/admin"
import { adminApplicationsApi } from "@/app/network/admin/applications.api"
import { StatusBadge } from "@/components/apply/status-badge"
import { Input } from "@/components/ui/input"
import { Pagination, usePagination } from "@/components/admin/pagination"
import { PERIODS, STATUS_FILTERS, completionPercent, inLastHours, ts, type StatusFilter } from "@/components/admin/filters"
import { cn } from "@/lib/utils"
import type { ApplicationStatus, ScoredApplication } from "@fm/shared"

type SortKey = "name" | "status" | "createdAt" | "submittedAt" | "fileCount" | "score" | "completion"
type SortDir = "asc" | "desc"

type PeriodField = "submittedAt" | "createdAt"

// Ordine logică pentru sortarea pe status.
const STATUS_ORDER: ApplicationStatus[] = ["submitted", "under_review", "waitlist", "accepted", "rejected", "draft"]

function formatDate(d: Date | string | null): string {
  if (!d) return "-"
  return new Date(d).toLocaleDateString("ro-RO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Europe/Bucharest",
  })
}

function formatTime(d: Date | string | null): string {
  if (!d) return ""
  return new Date(d).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest" })
}

export function CandidateTable() {
  const { data, isLoading, error } = useCandidates()
  // Scorul de ranking din config-ul de lucru curent (previzualizare).
  const results = useRankingResults("draft")
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<StatusFilter>("all")
  const [periodHours, setPeriodHours] = useState(0)
  const [periodField, setPeriodField] = useState<PeriodField>("submittedAt")
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "submittedAt", dir: "desc" })
  // Modul „export PDF în bulk": checkbox-urile apar doar cât e activ.
  const [bulkMode, setBulkMode] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const bulk = useBulkPdfExport()

  // Map applicationId → scor calculat.
  const scoreById = useMemo(() => {
    const m = new Map<string, ScoredApplication>()
    for (const r of results.data?.results ?? []) m.set(r.applicationId, r)
    return m
  }, [results.data])

  // Aplicațiile din fereastra de timp aleasă (după trimitere sau după începere).
  const inPeriod = useMemo(() => {
    if (!periodHours) return data ?? []
    return (data ?? []).filter((a) => inLastHours(a[periodField], periodHours))
  }, [data, periodHours, periodField])

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: inPeriod.length }
    for (const a of inPeriod) c[a.status] = (c[a.status] ?? 0) + 1
    return c
  }, [inPeriod])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = inPeriod.filter((a) => {
      if (filter !== "all" && a.status !== filter) return false
      if (!q) return true
      return a.fullName.toLowerCase().includes(q) || (a.applicant.email ?? "").toLowerCase().includes(q)
    })

    // Scorul folosit la sortare: procentul doar dacă e eligibil, altfel „lipsă" (la coadă).
    const scoreOf = (id: string): number | null => {
      const s = scoreById.get(id)
      return s && s.eligible ? s.percent : null
    }
    const mul = sort.dir === "asc" ? 1 : -1
    return [...filtered].sort((a, b) => {
      switch (sort.key) {
        case "name":
          return mul * a.fullName.localeCompare(b.fullName, "ro")
        case "status":
          return mul * (STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status))
        case "createdAt":
          return mul * (ts(a.createdAt) - ts(b.createdAt))
        case "submittedAt":
          return mul * (ts(a.submittedAt) - ts(b.submittedAt))
        case "fileCount":
          return mul * (a.fileCount - b.fileCount)
        case "completion":
          return mul * (completionPercent(a.completion) - completionPercent(b.completion))
        case "score": {
          const sa = scoreOf(a.id)
          const sb = scoreOf(b.id)
          if (sa === null && sb === null) return 0
          if (sa === null) return 1 // fără scor mereu la coadă
          if (sb === null) return -1
          return mul * (sa - sb)
        }
      }
    })
  }, [inPeriod, query, filter, sort, scoreById])
  const { pageItems, ...pagination } = usePagination(rows)

  // Doar aplicațiile trimise se pot exporta (la fel ca butonul din pagina candidatului).
  const exportable = useMemo(() => rows.filter((a) => a.status !== "draft"), [rows])
  const allSelected = exportable.length > 0 && exportable.every((a) => selected.has(a.id))

  function toggleOne(id: string) {
    setSelected((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // „Toate" = toate aplicațiile exportabile din filtrul curent, pe toate paginile.
  function toggleAll() {
    setSelected((s) => {
      const next = new Set(s)
      for (const a of exportable) {
        if (allSelected) next.delete(a.id)
        else next.add(a.id)
      }
      return next
    })
  }

  function exitBulk() {
    setBulkMode(false)
    setSelected(new Set())
    bulk.reset()
  }

  function toggleSort(key: SortKey) {
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "name" || key === "status" ? "asc" : "desc" }
    )
  }

  if (isLoading) return <p className="text-muted-foreground">Se încarcă candidații…</p>
  if (error) return <p className="text-destructive">Nu am putut încărca candidații. Încearcă din nou.</p>

  if ((data ?? []).length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card p-10 text-center text-muted-foreground">
        Nu există încă aplicații pentru cohorta curentă.
      </div>
    )
  }

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setFilter(f.value)}
              className={cn(
                "rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
                filter === f.value
                  ? "bg-brand-deep text-white dark:bg-primary dark:text-brand-deep"
                  : "bg-secondary text-muted-foreground hover:text-foreground"
              )}
            >
              {f.label}
              {counts[f.value] ? <span className="ml-1.5 opacity-70">{counts[f.value]}</span> : null}
            </button>
          ))}
        </div>
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Caută nume sau email…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Perioadă:</span>
        <select
          value={periodHours}
          onChange={(e) => setPeriodHours(Number(e.target.value))}
          className="h-9 rounded-lg border border-input bg-background px-2 text-sm"
        >
          {PERIODS.map((p) => (
            <option key={p.hours} value={p.hours}>
              {p.label}
            </option>
          ))}
        </select>
        <span className="text-muted-foreground">după</span>
        <select
          value={periodField}
          onChange={(e) => setPeriodField(e.target.value as PeriodField)}
          className="h-9 rounded-lg border border-input bg-background px-2 text-sm"
        >
          <option value="submittedAt">data trimiterii</option>
          <option value="createdAt">data începerii</option>
        </select>
        {!bulkMode ? (
          <button
            type="button"
            onClick={() => setBulkMode(true)}
            className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:border-brand-light"
          >
            <FileDown className="size-4" />
            Export PDF bulk
          </button>
        ) : null}
      </div>

      {bulkMode ? (
        <BulkExportBar
          count={selected.size}
          state={bulk.state}
          nameOf={(id) => data?.find((a) => a.id === id)?.fullName ?? id}
          onExport={(variant) => bulk.run([...selected], variant)}
          onCancel={exitBulk}
        />
      ) : null}

      <div className="mt-6 overflow-hidden rounded-2xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                {bulkMode ? (
                  <th className="w-10 py-3 pl-5 pr-0">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      disabled={exportable.length === 0 || bulk.state.running}
                      aria-label="Selectează toți candidații din filtru"
                      title="Toți candidații din filtrul curent (toate paginile)"
                      className="size-4 cursor-pointer accent-primary disabled:cursor-not-allowed"
                    />
                  </th>
                ) : null}
                <SortHeader label="Candidat" sortKey="name" sort={sort} onSort={toggleSort} />
                <SortHeader label="Status" sortKey="status" sort={sort} onSort={toggleSort} />
                <SortHeader label="Începută" sortKey="createdAt" sort={sort} onSort={toggleSort} />
                <SortHeader label="Trimisă" sortKey="submittedAt" sort={sort} onSort={toggleSort} />
                <SortHeader label="Fișiere" sortKey="fileCount" sort={sort} onSort={toggleSort} />
                <SortHeader label="Scor ranking" sortKey="score" sort={sort} onSort={toggleSort} />
                <SortHeader label="Completare" sortKey="completion" sort={sort} onSort={toggleSort} />
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {pageItems.map((a, i) => (
                <tr
                  key={a.id}
                  className="group transition-colors hover:bg-secondary/40 motion-safe:animate-fade-rise"
                  style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}
                >
                  {bulkMode ? (
                    <td className="w-10 py-4 pl-5 pr-0">
                      <input
                        type="checkbox"
                        checked={selected.has(a.id)}
                        onChange={() => toggleOne(a.id)}
                        disabled={a.status === "draft" || bulk.state.running}
                        aria-label={`Selectează ${a.fullName}`}
                        title={a.status === "draft" ? "Ciornele nu se pot exporta" : undefined}
                        className="size-4 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-40"
                      />
                    </td>
                  ) : null}
                  <td className="px-5 py-4">
                    <Link href={`/admin/candidati/${a.id}`} className="block">
                      <span className="font-medium text-foreground">{a.fullName}</span>
                      <span className="block text-xs text-muted-foreground">{a.applicant.email ?? "-"}</span>
                    </Link>
                  </td>
                  <td className="px-5 py-4">
                    <StatusBadge status={a.status} />
                  </td>
                  <DateTimeCell value={a.createdAt} />
                  <DateTimeCell value={a.submittedAt} />
                  <td className="px-5 py-4 text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Paperclip className="size-3.5" />
                      {a.fileCount}
                    </span>
                  </td>
                  <td className="px-5 py-4">
                    <ScoreCell scored={scoreById.get(a.id)} loading={results.isLoading} error={!!results.error} />
                  </td>
                  <td className="px-5 py-4">
                    <CompletionCell completion={a.completion} />
                  </td>
                  <td className="px-5 py-4 text-right">
                    <Link
                      href={`/admin/candidati/${a.id}`}
                      className="inline-flex items-center gap-1 text-sm font-medium text-primary opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      Vezi <ArrowRight className="size-4" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">Niciun candidat nu se potrivește filtrului.</p>
        ) : null}
        <Pagination {...pagination} />
      </div>
    </div>
  )
}

type PdfVariant = "full" | "short"

interface BulkState {
  running: boolean
  done: number
  total: number
  /** Aplicațiile care n-au putut fi exportate, cu motivul. */
  failed: { id: string; error: string }[]
}

// Câte PDF-uri se generează în paralel pe server (fiecare descarcă documentele din R2).
const BULK_CONCURRENCY = 2

// Generează PDF-urile pe rând prin același endpoint ca exportul individual și le
// descarcă pe fiecare ca fișier separat (<Nume_Prenume>.pdf, sau <Nume_Prenume>-scurt.pdf
// pentru varianta scurtă). Descărcarea se face
// printr-un iframe ascuns: linkul semnat are Content-Disposition: attachment, iar
// iframe-urile nu se anulează unul pe altul cum ar face navigarea paginii.
function useBulkPdfExport() {
  const [state, setState] = useState<BulkState>({ running: false, done: 0, total: 0, failed: [] })

  async function run(ids: string[], variant: PdfVariant) {
    if (ids.length === 0) return
    setState({ running: true, done: 0, total: ids.length, failed: [] })
    let next = 0
    const worker = async () => {
      while (next < ids.length) {
        const id = ids[next++]
        const res = await adminApplicationsApi.exportPdf(id, variant)
        const url = res.success ? res.data?.url : undefined
        if (url) downloadInIframe(url)
        const failure = url ? null : { id, error: res.success ? "Exportul a eșuat." : res.error }
        setState((s) => ({ ...s, done: s.done + 1, failed: failure ? [...s.failed, failure] : s.failed }))
      }
    }
    await Promise.all(Array.from({ length: Math.min(BULK_CONCURRENCY, ids.length) }, worker))
    setState((s) => ({ ...s, running: false }))
  }

  function reset() {
    setState({ running: false, done: 0, total: 0, failed: [] })
  }

  return { state, run, reset }
}

function downloadInIframe(url: string) {
  const frame = document.createElement("iframe")
  frame.style.display = "none"
  frame.src = url
  document.body.appendChild(frame)
  // Linkul semnat expiră oricum în 5 min; descărcarea a pornit demult.
  setTimeout(() => frame.remove(), 60_000)
}

function BulkExportBar({
  count,
  state,
  nameOf,
  onExport,
  onCancel,
}: {
  count: number
  state: BulkState
  nameOf: (id: string) => string
  onExport: (variant: PdfVariant) => void
  onCancel: () => void
}) {
  const finished = !state.running && state.total > 0
  return (
    <div className="mt-4 rounded-xl border border-border bg-secondary/40 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-medium text-foreground">
          {count === 1 ? "1 candidat selectat" : `${count} candidați selectați`}
        </span>
        {state.running ? (
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Se generează {state.done} / {state.total}…
          </span>
        ) : finished ? (
          <span className="text-muted-foreground">
            Gata: {state.total - state.failed.length} din {state.total} PDF-uri descărcate.
          </span>
        ) : (
          <span className="text-muted-foreground">Ciornele nu se pot exporta.</span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => onExport("short")}
            disabled={count === 0 || state.running}
            title="Nume, domiciliu, facultate, părinți, situații speciale și scrisorile"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 font-medium text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FileDown className="size-4" />
            PDF scurt {count > 0 ? `(${count})` : ""}
          </button>
          <button
            type="button"
            onClick={() => onExport("full")}
            disabled={count === 0 || state.running}
            title="Toate răspunsurile și toate documentele încărcate"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-deep px-3 font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-primary dark:text-brand-deep"
          >
            <FileDown className="size-4" />
            PDF complet {count > 0 ? `(${count})` : ""}
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={state.running}
            className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="size-4" />
            Închide
          </button>
        </div>
      </div>
      {state.total > 1 && state.running ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Fiecare candidat se descarcă într-un fișier separat. Dacă browserul întreabă, permite descărcarea mai multor
          fișiere.
        </p>
      ) : null}
      {state.failed.length > 0 ? (
        <ul className="mt-2 space-y-0.5 text-xs text-destructive">
          {state.failed.map((f) => (
            <li key={f.id}>
              {nameOf(f.id)}: {f.error}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function DateTimeCell({ value }: { value: Date | string | null }) {
  return (
    <td className="whitespace-nowrap px-5 py-4 text-muted-foreground">
      {formatDate(value)}
      {value ? <span className="block text-xs">{formatTime(value)}</span> : null}
    </td>
  )
}

function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
}: {
  label: string
  sortKey: SortKey
  sort: { key: SortKey; dir: SortDir }
  onSort: (key: SortKey) => void
}) {
  const active = sort.key === sortKey
  return (
    <th className="px-5 py-3 font-medium">
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          "inline-flex items-center gap-1 uppercase tracking-wide transition-colors hover:text-foreground",
          active && "text-foreground"
        )}
      >
        {label}
        {active ? (
          sort.dir === "asc" ? (
            <ChevronUp className="size-3.5" />
          ) : (
            <ChevronDown className="size-3.5" />
          )
        ) : (
          <ChevronsUpDown className="size-3.5 opacity-40" />
        )}
      </button>
    </th>
  )
}

// Celula de scor: procent + rang dacă e eligibil; altfel motivul pentru care lipsește.
function ScoreCell({ scored, loading, error }: { scored?: ScoredApplication; loading: boolean; error: boolean }) {
  if (loading) return <span className="text-xs text-muted-foreground">Se calculează…</span>
  if (error) return <NoScore reason="Scorul nu s-a putut încărca" />
  if (!scored) return <NoScore reason="Aplicația nu e inclusă în calcul" />
  if (!scored.eligible) {
    const why = scored.failedRules.length ? scored.failedRules.join(", ") : "criterii de eligibilitate nedeplinite"
    return <NoScore reason={`Neeligibil: ${why}`} label="Neeligibil" />
  }
  return (
    <span className="inline-flex items-baseline gap-1.5">
      <span className="font-semibold text-foreground">{scored.percent.toFixed(1)}%</span>
      {scored.rank != null ? <span className="text-xs text-muted-foreground">#{scored.rank}</span> : null}
    </span>
  )
}

// Indicator mic de progres: bară + procent; detaliul (x din y câmpuri) în tooltip.
function CompletionCell({ completion }: { completion: { filled: number; total: number } }) {
  const pct = completionPercent(completion)
  return (
    <span
      className="inline-flex items-center gap-2"
      title={`${completion.filled} din ${completion.total} câmpuri obligatorii completate`}
    >
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-secondary">
        <span
          className={cn("block h-full rounded-full", pct === 100 ? "bg-emerald-500" : "bg-primary")}
          style={{ width: `${pct}%` }}
        />
      </span>
      <span className="font-mono text-xs tabular-nums text-muted-foreground">{pct}%</span>
    </span>
  )
}

function NoScore({ reason, label = "-" }: { reason: string; label?: string }) {
  return (
    <span className="inline-flex flex-col" title={reason}>
      <span className="font-medium text-muted-foreground">{label}</span>
      <span className="max-w-[220px] truncate text-xs text-muted-foreground/80">{reason}</span>
    </span>
  )
}
