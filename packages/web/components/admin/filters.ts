import type { ApplicationStatus } from "@fm/shared"

// Filtrele comune pentru tabelele admin (Candidați, Utilizatori).

export type StatusFilter = ApplicationStatus | "all"

export const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "Toate" },
  { value: "draft", label: "Draft" },
  { value: "submitted", label: "Trimise" },
  { value: "under_review", label: "În evaluare" },
  { value: "accepted", label: "Acceptate" },
  { value: "waitlist", label: "Așteptare" },
  { value: "rejected", label: "Respinse" },
]

// Ferestre de timp pentru filtrul „Perioadă" (în ore; 0 = oricând).
export const PERIODS: { hours: number; label: string }[] = [
  { hours: 0, label: "Oricând" },
  { hours: 1, label: "Ultima oră" },
  { hours: 3, label: "Ultimele 3 ore" },
  { hours: 7, label: "Ultimele 7 ore" },
  { hours: 24, label: "Ultimele 24 de ore" },
  { hours: 48, label: "Ultimele 2 zile" },
  { hours: 24 * 7, label: "Ultimele 7 zile" },
  { hours: 24 * 30, label: "Ultimele 30 de zile" },
]

// Intervale de completare (procent, inclusiv).
export type CompletionFilter = "any" | "lt50" | "50to79" | "gte80" | "full"

export const COMPLETION_FILTERS: { value: CompletionFilter; label: string; test: (pct: number) => boolean }[] = [
  { value: "any", label: "Orice completare", test: () => true },
  { value: "lt50", label: "Sub 50%", test: (p) => p < 50 },
  { value: "50to79", label: "50–79%", test: (p) => p >= 50 && p < 80 },
  { value: "gte80", label: "80% sau mai mult", test: (p) => p >= 80 },
  { value: "full", label: "100%", test: (p) => p === 100 },
]

export function completionPercent(c: { filled: number; total: number }): number {
  return c.total ? Math.round((c.filled / c.total) * 100) : 0
}

export function ts(d: Date | string | null): number {
  return d ? new Date(d).getTime() : 0
}

export function inLastHours(d: Date | string | null, hours: number): boolean {
  if (!hours) return true
  return d != null && ts(d) >= Date.now() - hours * 3_600_000
}
