import { sql } from "../../database/db"
import { SettingsService } from "../settings/settings.service"
import { toUser } from "../auth/auth.service"
import { deriveFullName } from "../applications/applications.service"
import { analyzeCompletion, completionPercent, incomeOverThreshold, submitBlockers } from "../applications/completion"
import { FORM_SCHEMA, isFieldVisible } from "@fm/shared"
import type {
  AnalyticsOverview,
  AnswerValue,
  ApplicationStatus,
  CountItem,
  NearCompleteCandidate,
  UserWithApplication,
} from "@fm/shared"

const TZ = "Europe/Bucharest"
const DAY_MS = 86_400_000
// Pragul minim pentru lista „Aproape gata"; clientul filtrează mai departe (60/70/80%).
const NEAR_COMPLETE_PERCENT = 60

const STATUSES: ApplicationStatus[] = ["draft", "submitted", "under_review", "accepted", "rejected", "waitlist"]

// Cheie de zi (YYYY-MM-DD) și oră (0–23) în fusul orar al programului.
const dayKey = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(d)
const hourOf = (d: Date) =>
  Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: TZ }).format(d))

interface AppRow {
  id: string
  userId: string
  status: ApplicationStatus
  answers: Record<string, AnswerValue>
  fileKeys: Set<string>
  fileCount: number
  createdAt: Date
  submittedAt: Date | null
  updatedAt: Date
  row: Record<string, unknown>
}

async function currentCohort(): Promise<string> {
  return (await SettingsService.getCurrentCohort()) ?? "default"
}

async function loadApplications(cohort: string): Promise<AppRow[]> {
  const rows = await sql`
    SELECT
      a.id, a.user_id, a.status, a.answers, a.created_at, a.submitted_at, a.updated_at,
      u.email, u.name AS u_name, u.first_name AS u_first, u.last_name AS u_last,
      (SELECT COUNT(*) FROM application_files f WHERE f.application_id = a.id) AS file_count,
      (SELECT ARRAY_AGG(DISTINCT f.field_key) FROM application_files f WHERE f.application_id = a.id) AS file_keys
    FROM applications a
    JOIN users u ON u.id = a.user_id
    WHERE a.cohort = ${cohort}
  `
  return rows.map((r) => ({
    id: r.id as string,
    userId: r.user_id as string,
    status: r.status as ApplicationStatus,
    answers: (r.answers as Record<string, AnswerValue>) ?? {},
    fileKeys: new Set((r.file_keys as string[] | null) ?? []),
    fileCount: Number(r.file_count ?? 0),
    createdAt: new Date(r.created_at as string),
    submittedAt: r.submitted_at ? new Date(r.submitted_at as string) : null,
    updatedAt: new Date(r.updated_at as string),
    row: r,
  }))
}

// Jurnalul de emailuri e opțional: dacă migrarea 014 nu a rulat încă, analytics
// și panoul de utilizatori funcționează în continuare, doar fără aceste date.
async function lastEmailByUser(): Promise<Map<string, Date>> {
  try {
    const rows = await sql`
      SELECT user_id, MAX(sent_at) AS last FROM email_log
      WHERE status = 'sent' AND user_id IS NOT NULL GROUP BY user_id
    `
    return new Map(rows.map((r) => [r.user_id as string, new Date(r.last as string)]))
  } catch {
    return new Map()
  }
}

function countBy(values: (string | null | undefined)[], limit?: number): CountItem[] {
  const m = new Map<string, number>()
  for (const v of values) {
    const k = v == null || v === "" ? "Necompletat" : String(v)
    m.set(k, (m.get(k) ?? 0) + 1)
  }
  // „Necompletat" (draft-uri care n-au ajuns la câmp) stă mereu la final, în afara top-ului.
  const empty = m.get("Necompletat")
  m.delete("Necompletat")
  const items = [...m.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count)
  const tail = empty ? [{ label: "Necompletat", count: empty }] : []
  if (!limit || items.length <= limit) return [...items, ...tail]
  const rest = items.slice(limit).reduce((s, i) => s + i.count, 0)
  return [...items.slice(0, limit), { label: "Altele", count: rest }, ...tail]
}

function optionLabel(key: string, value: AnswerValue | undefined): string | null {
  if (value == null || value === "") return null
  const field = FORM_SCHEMA.flatMap((s) => s.fields).find((f) => f.key === key)
  return field?.options?.find((o) => o.value === String(value))?.label ?? String(value)
}

// Universitate × an de studiu: anii în ordinea din formular,
// universitățile după numărul total de aplicații.
function universityByYear(apps: { answers: Record<string, AnswerValue> }[]): (CountItem & { years: CountItem[] })[] {
  const yearOptions = FORM_SCHEMA.flatMap((s) => s.fields).find((f) => f.key === "study_year")?.options ?? []
  const byUni = new Map<string, Map<string, number>>()
  for (const a of apps) {
    const uni = optionLabel("university", a.answers.university) ?? "Necompletat"
    const year = optionLabel("study_year", a.answers.study_year) ?? "Necompletat"
    const years = byUni.get(uni) ?? new Map<string, number>()
    years.set(year, (years.get(year) ?? 0) + 1)
    byUni.set(uni, years)
  }
  const order = [...yearOptions.map((o) => o.label), "Necompletat"]
  return [...byUni.entries()]
    .map(([label, years]) => ({
      label,
      count: [...years.values()].reduce((s, n) => s + n, 0),
      years: order.filter((y) => years.has(y)).map((y) => ({ label: y, count: years.get(y)! })),
    }))
    .sort((a, b) => (a.label === "Necompletat" ? 1 : b.label === "Necompletat" ? -1 : b.count - a.count))
}

function numeric(v: AnswerValue | undefined): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

function mean(values: (number | null)[]): number | null {
  const xs = values.filter((v): v is number => v !== null)
  return xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null
}

export class AnalyticsService {
  static async overview(): Promise<AnalyticsOverview> {
    const cohort = await currentCohort()
    const [apps, students] = await Promise.all([
      loadApplications(cohort),
      sql`SELECT id, created_at FROM users WHERE role = 'STUDENT'`,
    ])

    const analyzed = apps.map((a) => {
      const c = analyzeCompletion(a.answers, a.fileKeys)
      return { ...a, completion: c, percent: completionPercent(c) }
    })
    const drafts = analyzed.filter((a) => a.status === "draft")
    const submitted = analyzed.filter((a) => a.status !== "draft")
    const startedUsers = new Set(apps.map((a) => a.userId))
    const notStarted = students.filter((u) => !startedUsers.has(u.id as string)).length

    const statusCounts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<ApplicationStatus, number>
    for (const a of apps) statusCounts[a.status]++

    // Pâlnie: fiecare treaptă include candidații care au ajuns mai departe (trimise = 100%).
    const reached = (pct: number) => analyzed.filter((a) => a.status !== "draft" || a.percent >= pct).length
    const funnel: CountItem[] = [
      { label: "Conturi student", count: students.length },
      { label: "Aplicație începută", count: apps.length },
      { label: "≥ 50% completată", count: reached(50) },
      { label: "≥ 80% completată", count: reached(80) },
      { label: "100% completată", count: reached(100) },
      { label: "Trimisă", count: submitted.length },
    ]

    const buckets: [string, (p: number) => boolean][] = [
      ["0–19%", (p) => p < 20],
      ["20–39%", (p) => p >= 20 && p < 40],
      ["40–59%", (p) => p >= 40 && p < 60],
      ["60–79%", (p) => p >= 60 && p < 80],
      ["80–99%", (p) => p >= 80 && p < 100],
      ["100%", (p) => p === 100],
    ]
    const completionBuckets = buckets.map(([label, test]) => ({
      label,
      count: drafts.filter((d) => test(d.percent)).length,
    }))

    const nearComplete: NearCompleteCandidate[] = drafts
      .filter((d) => d.percent >= NEAR_COMPLETE_PERCENT)
      .map((d) => ({
        applicationId: d.id,
        userId: d.userId,
        fullName: deriveFullName(d.answers, d.row),
        email: (d.row.email as string | null) ?? null,
        percent: d.percent,
        filled: d.completion.filled,
        total: d.completion.total,
        updatedAt: d.updatedAt.toISOString(),
        missing: d.completion.missing,
        blockers: submitBlockers(d.answers),
      }))
      .sort((a, b) => b.percent - a.percent || b.updatedAt.localeCompare(a.updatedAt))

    // Câmpurile obligatorii lipsă cel mai des în draft-uri.
    const missingCounts = new Map<string, { label: string; section: string; count: number }>()
    for (const d of drafts) {
      for (const m of d.completion.missing) {
        if (!m.required) continue
        const e = missingCounts.get(m.key) ?? { label: m.label, section: m.section, count: 0 }
        e.count++
        missingCounts.set(m.key, e)
      }
    }
    const topMissing = [...missingCounts.values()].sort((a, b) => b.count - a.count).slice(0, 15)

    // Secțiune completă = toate câmpurile ei obligatorii vizibile sunt completate.
    const sectionCompletion = FORM_SCHEMA.filter((s) =>
      s.fields.some((f) => !f.derived && !f.archived)
    ).map((s) => ({
      section: s.title,
      total: drafts.length,
      complete: drafts.filter((d) => !d.completion.missing.some((m) => m.section === s.title)).length,
    }))

    const docFields = FORM_SCHEMA.flatMap((s) => s.fields).filter((f) => f.type === "file" && !f.archived)
    const documents = docFields.map((f) => {
      const applicable = analyzed.filter((a) => isFieldVisible(f, a.answers))
      return { label: f.label, total: applicable.length, uploaded: applicable.filter((a) => a.fileKeys.has(f.key)).length }
    })

    // Ultimele 30 de zile.
    const today = Date.now()
    const days = Array.from({ length: 30 }, (_, i) => dayKey(new Date(today - (29 - i) * DAY_MS)))
    const daily = days.map((date) => ({ date, accounts: 0, started: 0, submitted: 0 }))
    const byDay = new Map(daily.map((d) => [d.date, d]))
    for (const u of students) {
      const d = byDay.get(dayKey(new Date(u.created_at as string)))
      if (d) d.accounts++
    }
    for (const a of apps) {
      const s = byDay.get(dayKey(a.createdAt))
      if (s) s.started++
      if (a.submittedAt) {
        const t = byDay.get(dayKey(a.submittedAt))
        if (t) t.submitted++
      }
    }

    const submitHours = Array.from({ length: 24 }, () => 0)
    for (const a of apps) if (a.submittedAt) submitHours[hourOf(a.submittedAt)]++

    const staleDrafts = [3, 7, 14].map((days) => ({
      days,
      count: drafts.filter((d) => today - d.updatedAt.getTime() > days * DAY_MS).length,
    }))

    // Profilul se face pe toate aplicațiile începute (draft-uri incluse), nu doar pe cele trimise.
    const ans = (k: string) => apps.map((a) => a.answers[k])

    return {
      cohort,
      generatedAt: new Date().toISOString(),
      totals: {
        accounts: students.length,
        notStarted,
        started: apps.length,
        drafts: drafts.length,
        submitted: submitted.length,
        avgDraftCompletion: drafts.length
          ? Math.round(drafts.reduce((s, d) => s + d.percent, 0) / drafts.length)
          : 0,
        incomeBlocked: drafts.filter((d) => incomeOverThreshold(d.answers) !== null).length,
      },
      statusCounts,
      funnel,
      completionBuckets,
      nearComplete,
      topMissing,
      sectionCompletion,
      documents,
      daily,
      submitHours,
      staleDrafts,
      breakdowns: {
        university: countBy(ans("university").map((v) => optionLabel("university", v))),
        faculty: countBy(ans("faculty").map((v) => (v == null ? null : String(v))), 10),
        studyYear: countBy(ans("study_year").map((v) => optionLabel("study_year", v))),
        environment: countBy(ans("environment").map((v) => optionLabel("environment", v))),
        county: countBy(ans("county").map((v) => (v == null ? null : String(v))), 10),
        universityByYear: universityByYear(apps),
      },
      averages: {
        bacAverage: mean(ans("bac_average").map(numeric)),
        admissionGrade: mean(ans("admission_grade").map(numeric)),
        facultyAverage: mean(ans("faculty_average").map(numeric)),
      },
    }
  }

  /** Toți utilizatorii, cu aplicația din cohorta curentă (sau `null`) și ultimul email primit. */
  static async listUsersWithApplication(): Promise<UserWithApplication[]> {
    const cohort = await currentCohort()
    const [users, apps, lastEmails] = await Promise.all([
      sql`SELECT * FROM users ORDER BY created_at DESC`,
      loadApplications(cohort),
      lastEmailByUser(),
    ])
    const appByUser = new Map(apps.map((a) => [a.userId, a]))
    return users.map((row) => {
      const a = appByUser.get(row.id as string)
      const c = a ? analyzeCompletion(a.answers, a.fileKeys) : null
      return {
        ...toUser(row),
        application:
          a && c
            ? {
                id: a.id,
                status: a.status,
                createdAt: a.createdAt,
                submittedAt: a.submittedAt,
                updatedAt: a.updatedAt,
                completion: { filled: c.filled, total: c.total },
                fileCount: a.fileCount,
              }
            : null,
        lastEmailedAt: lastEmails.get(row.id as string) ?? null,
      }
    })
  }

  /** Datele de personalizare pentru emailurile bulk, pentru un set de utilizatori. */
  static async recipientContext(userIds: string[]): Promise<
    Map<
      string,
      {
        email: string | null
        firstName: string
        lastName: string
        percent: number | null
        missingRequired: string[]
      }
    >
  > {
    const cohort = await currentCohort()
    const [users, apps] = await Promise.all([
      sql`SELECT id, email, name, first_name, last_name FROM users WHERE id = ANY(${userIds})`,
      loadApplications(cohort),
    ])
    const appByUser = new Map(apps.filter((a) => userIds.includes(a.userId)).map((a) => [a.userId, a]))
    const out = new Map<string, { email: string | null; firstName: string; lastName: string; percent: number | null; missingRequired: string[] }>()
    for (const u of users) {
      const a = appByUser.get(u.id as string)
      const c = a ? analyzeCompletion(a.answers, a.fileKeys) : null
      const fromAnswers = (k: string) => {
        const v = a?.answers[k]
        return typeof v === "string" ? v.trim() : ""
      }
      const nameParts = typeof u.name === "string" ? u.name.trim().split(/\s+/) : []
      out.set(u.id as string, {
        email: (u.email as string | null) ?? null,
        firstName: fromAnswers("first_name") || ((u.first_name as string | null) ?? "").trim() || nameParts[0] || "",
        lastName: fromAnswers("last_name") || ((u.last_name as string | null) ?? "").trim(),
        percent: c ? completionPercent(c) : null,
        missingRequired: c ? c.missing.filter((m) => m.required).map((m) => m.label) : [],
      })
    }
    return out
  }
}
