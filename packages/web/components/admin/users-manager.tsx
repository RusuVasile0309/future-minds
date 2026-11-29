"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Loader2, Mail, Search, Trash2 } from "lucide-react"
import { useUsers, useSetUserRole, useDeleteUser } from "@/app/network/admin"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/components/apply/status-badge"
import { Pagination, usePagination } from "@/components/admin/pagination"
import { BulkEmailDialog } from "@/components/admin/bulk-email-dialog"
import {
  COMPLETION_FILTERS,
  PERIODS,
  STATUS_FILTERS,
  completionPercent,
  inLastHours,
  type CompletionFilter,
  type StatusFilter,
} from "@/components/admin/filters"
import { cn } from "@/lib/utils"
import type { User, UserRole, UserWithApplication } from "@fm/shared"

const ROLE_LABELS: Record<UserRole, string> = {
  STUDENT: "Student",
  ADMIN: "Admin",
  SUPER_USER: "Super user",
}

const ROLE_BADGE: Record<UserRole, string> = {
  STUDENT: "bg-secondary text-muted-foreground",
  ADMIN: "bg-brand-primary/10 text-brand-primary dark:text-primary",
  SUPER_USER: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400",
}

// Pe lângă statusurile din Candidați: fără aplicație, și „netrimise" (fără aplicație + draft),
// publicul țintă principal pentru emailurile de reminder.
type AppFilter = StatusFilter | "none" | "unsent"

const APP_FILTERS: { value: AppFilter; label: string }[] = [
  STATUS_FILTERS[0],
  { value: "unsent", label: "Netrimise" },
  { value: "none", label: "Neîncepute" },
  ...STATUS_FILTERS.slice(1),
]

type PeriodField = "createdAt" | "appCreatedAt" | "submittedAt"

function matchesApp(u: UserWithApplication, f: AppFilter): boolean {
  if (f === "all") return true
  if (f === "none") return !u.application
  if (f === "unsent") return !u.application || u.application.status === "draft"
  return u.application?.status === f
}

function periodDate(u: UserWithApplication, field: PeriodField): Date | null {
  if (field === "createdAt") return u.createdAt
  if (field === "appCreatedAt") return u.application?.createdAt ?? null
  return u.application?.submittedAt ?? null
}

function fullName(u: User): string {
  const composed = [u.lastName, u.firstName].filter(Boolean).join(" ")
  return composed || u.name || "-"
}

function formatDate(d: Date | string | null): string {
  if (!d) return "-"
  return new Date(d).toLocaleDateString("ro-RO", { day: "2-digit", month: "short", year: "numeric" })
}

export function UsersManager({ currentUserId, canManage }: { currentUserId: string; canManage: boolean }) {
  const { data, isLoading, error } = useUsers()
  const setRole = useSetUserRole()
  const removeUser = useDeleteUser()
  const [query, setQuery] = useState("")
  const [appFilter, setAppFilter] = useState<AppFilter>("all")
  const [roleFilter, setRoleFilter] = useState<UserRole | "all">("all")
  const [completionFilter, setCompletionFilter] = useState<CompletionFilter>("any")
  const [periodHours, setPeriodHours] = useState(0)
  const [periodField, setPeriodField] = useState<PeriodField>("createdAt")
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [emailOpen, setEmailOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  // Toate filtrele în afară de cel de aplicație — din ele se calculează contoarele.
  const base = useMemo(() => {
    const q = query.trim().toLowerCase()
    const completion = COMPLETION_FILTERS.find((c) => c.value === completionFilter)!
    return (data ?? []).filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false
      if (periodHours && !inLastHours(periodDate(u, periodField), periodHours)) return false
      if (completionFilter !== "any" && !completion.test(u.application ? completionPercent(u.application.completion) : 0)) {
        return false
      }
      if (!q) return true
      return fullName(u).toLowerCase().includes(q) || (u.email ?? "").toLowerCase().includes(q)
    })
  }, [data, query, roleFilter, completionFilter, periodHours, periodField])

  const counts = useMemo(() => {
    const c: Partial<Record<AppFilter, number>> = {}
    for (const f of APP_FILTERS) c[f.value] = base.filter((u) => matchesApp(u, f.value)).length
    return c
  }, [base])

  const rows = useMemo(() => base.filter((u) => matchesApp(u, appFilter)), [base, appFilter])
  const { pageItems, ...pagination } = usePagination(rows)

  // Selecția se golește la schimbarea filtrelor, ca destinatarii să fie mereu dintre cei vizibili.
  useEffect(() => setSelected(new Set()), [query, appFilter, roleFilter, completionFilter, periodHours, periodField])

  // Destinatari: selecția, sau toți cei filtrați dacă nu e nimic selectat.
  const recipients = useMemo(
    () => (selected.size ? rows.filter((u) => selected.has(u.id)) : rows),
    [rows, selected]
  )

  if (isLoading) return <p className="text-muted-foreground">Se încarcă utilizatorii…</p>
  if (error) return <p className="text-destructive">Nu am putut încărca utilizatorii.</p>

  const pageIds = pageItems.map((u) => u.id)
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id))

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function togglePage() {
    setSelected((s) => {
      const next = new Set(s)
      for (const id of pageIds) {
        if (allPageSelected) next.delete(id)
        else next.add(id)
      }
      return next
    })
  }

  async function changeRole(id: string, role: UserRole) {
    setActionError(null)
    setBusyId(id)
    const res = await setRole.mutateAsync({ id, role })
    setBusyId(null)
    if (!res.success) setActionError(res.error)
  }

  async function handleDelete(u: User) {
    setActionError(null)
    if (!confirm(`Ștergi definitiv utilizatorul ${fullName(u)} (${u.email ?? "fără email"})? Aplicația și documentele lui se șterg odată cu el.`)) {
      return
    }
    setBusyId(u.id)
    const res = await removeUser.mutateAsync(u.id)
    setBusyId(null)
    if (!res.success) setActionError(res.error)
  }

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {APP_FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setAppFilter(f.value)}
              className={cn(
                "rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
                appFilter === f.value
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
          <option value="createdAt">crearea contului</option>
          <option value="appCreatedAt">începerea aplicației</option>
          <option value="submittedAt">trimiterea aplicației</option>
        </select>
        <select
          value={completionFilter}
          onChange={(e) => setCompletionFilter(e.target.value as CompletionFilter)}
          className="h-9 rounded-lg border border-input bg-background px-2 text-sm sm:ml-3"
          aria-label="Completare"
        >
          {COMPLETION_FILTERS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as UserRole | "all")}
          className="h-9 rounded-lg border border-input bg-background px-2 text-sm"
          aria-label="Rol"
        >
          <option value="all">Toate rolurile</option>
          {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {rows.length} {rows.length === 1 ? "utilizator" : "utilizatori"}
          {selected.size ? (
            <>
              {" · "}
              <span className="font-medium text-foreground">{selected.size} selectați</span>
              {" · "}
              <button onClick={() => setSelected(new Set())} className="underline-offset-2 hover:underline">
                Golește selecția
              </button>
            </>
          ) : null}
          {selected.size < rows.length && rows.length > pageIds.length ? (
            <>
              {" · "}
              <button
                onClick={() => setSelected(new Set(rows.map((u) => u.id)))}
                className="underline-offset-2 hover:underline"
              >
                Selectează toți cei {rows.length} filtrați
              </button>
            </>
          ) : null}
        </p>
        {canManage ? (
          <Button size="sm" onClick={() => setEmailOpen(true)} disabled={recipients.length === 0}>
            <Mail className="size-4" />
            {selected.size ? `Trimite email (${selected.size} selectați)` : `Trimite email la cei filtrați (${rows.length})`}
          </Button>
        ) : null}
      </div>

      {actionError ? <p className="mt-3 text-sm text-destructive">{actionError}</p> : null}

      <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="w-10 py-3 pl-5">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={togglePage}
                    aria-label="Selectează toți de pe pagină"
                    className="size-4 accent-primary"
                  />
                </th>
                <th className="px-5 py-3 font-medium">Utilizator</th>
                <th className="px-5 py-3 font-medium">Rol</th>
                <th className="px-5 py-3 font-medium">Aplicație</th>
                <th className="px-5 py-3 font-medium">Completare</th>
                <th className="px-5 py-3 font-medium">Cont creat</th>
                <th className="px-5 py-3 font-medium">Ultimul email</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {pageItems.map((u) => {
                const isSelf = u.id === currentUserId
                const busy = busyId === u.id
                const pct = u.application ? completionPercent(u.application.completion) : null
                return (
                  <tr
                    key={u.id}
                    className={cn(
                      "hover:bg-secondary/40",
                      isSelf && "bg-secondary/30",
                      selected.has(u.id) && "bg-primary/5"
                    )}
                  >
                    <td className="py-4 pl-5">
                      <input
                        type="checkbox"
                        checked={selected.has(u.id)}
                        onChange={() => toggle(u.id)}
                        aria-label={`Selectează ${fullName(u)}`}
                        className="size-4 accent-primary"
                      />
                    </td>
                    <td className="px-5 py-4">
                      <span className="font-medium">
                        {fullName(u)}
                        {isSelf ? <span className="ml-2 text-xs text-muted-foreground">(tu)</span> : null}
                      </span>
                      <span className="block text-xs text-muted-foreground">{u.email ?? "-"}</span>
                    </td>
                    <td className="px-5 py-4">
                      {canManage && !isSelf ? (
                        <div className="flex items-center gap-2">
                          <select
                            value={u.role}
                            disabled={busy}
                            onChange={(e) => changeRole(u.id, e.target.value as UserRole)}
                            className="h-9 rounded-lg border border-input bg-background px-2 text-sm"
                          >
                            {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABELS[r]}
                              </option>
                            ))}
                          </select>
                          {busy ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : null}
                        </div>
                      ) : (
                        <span className={cn("inline-flex rounded-full px-3 py-1 text-xs font-semibold", ROLE_BADGE[u.role])}>
                          {ROLE_LABELS[u.role]}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      {u.application ? (
                        <Link href={`/admin/candidati/${u.application.id}`}>
                          <StatusBadge status={u.application.status} />
                        </Link>
                      ) : (
                        <span className="text-xs text-muted-foreground">Neîncepută</span>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      {pct === null ? (
                        <span className="text-xs text-muted-foreground">-</span>
                      ) : (
                        <span className="inline-flex items-center gap-2">
                          <span className="h-1.5 w-14 overflow-hidden rounded-full bg-secondary">
                            <span
                              className={cn("block h-full rounded-full", pct === 100 ? "bg-emerald-500" : "bg-primary")}
                              style={{ width: `${pct}%` }}
                            />
                          </span>
                          <span className="font-mono text-xs tabular-nums text-muted-foreground">{pct}%</span>
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-muted-foreground">{formatDate(u.createdAt)}</td>
                    <td className="px-5 py-4 text-muted-foreground">{formatDate(u.lastEmailedAt)}</td>
                    <td className="px-5 py-4 text-right">
                      {canManage && !isSelf ? (
                        <button
                          onClick={() => handleDelete(u)}
                          disabled={busy}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-secondary hover:text-destructive disabled:opacity-50"
                        >
                          <Trash2 className="size-3.5" /> Șterge
                        </button>
                      ) : null}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">Niciun utilizator găsit.</p>
        ) : null}
        <Pagination {...pagination} />
      </div>

      {!canManage ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Doar un <strong>Super user</strong> poate schimba roluri, șterge utilizatori sau trimite emailuri.
        </p>
      ) : null}

      {canManage ? (
        <BulkEmailDialog open={emailOpen} onClose={() => setEmailOpen(false)} recipients={recipients} />
      ) : null}
    </div>
  )
}
