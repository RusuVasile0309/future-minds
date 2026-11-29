import type { ApplicationStatus } from "./application"
import type { User } from "./auth"

// ── Analytics (portal admin) ──────────────────────────────────────────────────

/** Un câmp necompletat din formular (doar câmpurile vizibile pentru candidat). */
export interface MissingField {
  key: string
  label: string
  section: string
  required: boolean
}

/** Candidat cu aplicația aproape gata (≥ 80%) dar netrimisă, cu ce îi lipsește. */
export interface NearCompleteCandidate {
  applicationId: string
  userId: string
  fullName: string
  email: string | null
  percent: number
  filled: number
  total: number
  updatedAt: string
  missing: MissingField[]
  /**
   * Ce îl oprește la trimitere, dincolo de câmpurile goale: consimțăminte nebifate,
   * valori invalide, venit peste prag. Relevant mai ales pentru cei de la 100%.
   */
  blockers: string[]
}

export interface CountItem {
  label: string
  count: number
}

export interface AnalyticsOverview {
  cohort: string
  generatedAt: string
  totals: {
    /** Conturi cu rol Student. */
    accounts: number
    /** Studenți fără aplicație în cohorta curentă. */
    notStarted: number
    started: number
    drafts: number
    /** Aplicații trimise (orice status ≠ draft). */
    submitted: number
    avgDraftCompletion: number
    /** Draft-uri care nu pot fi trimise din cauza venitului peste prag. */
    incomeBlocked: number
  }
  statusCounts: Record<ApplicationStatus, number>
  funnel: CountItem[]
  /** Distribuția procentului de completare, doar pentru draft-uri. */
  completionBuckets: CountItem[]
  nearComplete: NearCompleteCandidate[]
  /** Câmpurile obligatorii lipsă cel mai des, în draft-uri. */
  topMissing: (CountItem & { section: string })[]
  /** % din draft-uri cu fiecare secțiune completă — arată unde se opresc. */
  sectionCompletion: { section: string; complete: number; total: number }[]
  /** Documente încărcate, din toate aplicațiile. */
  documents: { label: string; uploaded: number; total: number }[]
  /** Ultimele 30 de zile (Europe/Bucharest). */
  daily: { date: string; accounts: number; started: number; submitted: number }[]
  /** Ora din zi (0–23) la care se trimit aplicațiile. */
  submitHours: number[]
  /** Draft-uri inactive (după ultima modificare). */
  staleDrafts: { days: number; count: number }[]
  /** Profilul tuturor aplicațiilor începute (draft-uri incluse). */
  breakdowns: {
    university: CountItem[]
    faculty: CountItem[]
    studyYear: CountItem[]
    environment: CountItem[]
    county: CountItem[]
    /** Fiecare universitate, cu împărțirea pe ani de studiu (în ordinea anilor). */
    universityByYear: (CountItem & { years: CountItem[] })[]
  }
  averages: { bacAverage: number | null; admissionGrade: number | null; facultyAverage: number | null }
}

// ── Utilizatori + aplicație (panoul de utilizatori / email bulk) ──────────────

export interface UserApplicationInfo {
  id: string
  status: ApplicationStatus
  createdAt: Date
  submittedAt: Date | null
  updatedAt: Date
  completion: { filled: number; total: number }
  fileCount: number
}

export interface UserWithApplication extends User {
  /** Aplicația din cohorta curentă; `null` = nu a început-o. */
  application: UserApplicationInfo | null
  /** Ultimul email trimis din panoul admin (null dacă niciunul). */
  lastEmailedAt: Date | null
}

export interface BulkEmailInput {
  userIds: string[]
  subject: string
  body: string
  /** Adaugă un buton spre formularul de aplicare. */
  includeCta: boolean
}

export interface BulkEmailResult {
  sent: number
  failed: { userId: string; email: string | null; error: string }[]
  skipped: { userId: string; reason: string }[]
}
