import {
  FORM_SCHEMA,
  isFieldVisible,
  validateFieldValue,
  computeIncomePerMember,
  INCOME_PER_MEMBER_THRESHOLD,
} from "@fm/shared"
import type { AnswerValue, FormField, FormSection, MissingField } from "@fm/shared"

// Logica de completare / validare a unei aplicații, comună pentru trimitere,
// lista de candidați, analytics și placeholder-ele din emailurile bulk.

function isEmpty(field: FormField, v: AnswerValue | undefined): boolean {
  return (
    v === undefined ||
    v === null ||
    v === "" ||
    (Array.isArray(v) && v.length === 0) ||
    (field.type === "boolean" && typeof v !== "boolean")
  )
}

// Câmpuri obligatorii care NU intră în procentul de completare. Codul poștal a
// devenit obligatoriu târziu (nov. 2026): candidații care au trecut deja de pasul
// de adresă fără el nu trebuie să apară ca având ceva lipsă.
const EXCLUDED_FROM_COMPLETION = new Set(["postal_code"])

/**
 * Câmpuri obligatorii vizibile completate / total (fără opționale, derivate,
 * arhivate sau excluse explicit) + lista celor goale. Fișierele contează drept
 * completate dacă există cel puțin un document încărcat pe câmp.
 */
export function analyzeCompletion(
  answers: Record<string, AnswerValue>,
  fileKeys: Set<string>
): { filled: number; total: number; missing: MissingField[] } {
  let filled = 0
  let total = 0
  const missing: MissingField[] = []
  for (const section of FORM_SCHEMA) {
    for (const field of section.fields) {
      if (!field.required || field.derived || field.archived || EXCLUDED_FROM_COMPLETION.has(field.key)) continue
      if (!isFieldVisible(field, answers)) continue
      total++
      const done = field.type === "file" ? fileKeys.has(field.key) : !isEmpty(field, answers[field.key])
      if (done) filled++
      else missing.push({ key: field.key, label: field.label, section: section.title, required: field.required })
    }
  }
  return { filled, total, missing }
}

export function computeCompletion(
  answers: Record<string, AnswerValue>,
  fileKeys: Set<string>
): { filled: number; total: number } {
  const { filled, total } = analyzeCompletion(answers, fileKeys)
  return { filled, total }
}

export function completionPercent(c: { filled: number; total: number }): number {
  return c.total ? Math.round((c.filled / c.total) * 100) : 0
}

/** Etichetele câmpurilor obligatorii necompletate (inclusiv consimțămintele nebifate). */
export function missingRequired(
  sections: FormSection[],
  answers: Record<string, AnswerValue>,
  fileKeys: Set<string>
): string[] {
  const missing: string[] = []
  for (const section of sections) {
    for (const field of section.fields) {
      // Câmpurile derivate (ex. statut orfan) nu se completează manual.
      if (field.derived) continue
      if (!field.required) continue
      // Câmpurile ascunse de condiții (ex. venit părinte decedat) nu se cer.
      if (!isFieldVisible(field, answers)) continue
      if (field.type === "file") {
        if (!fileKeys.has(field.key)) missing.push(field.label)
        continue
      }
      // Consimțăminte: trebuie bifate explicit (true).
      if (field.requiredTrue) {
        if (answers[field.key] !== true) missing.push(field.label)
        continue
      }
      if (isEmpty(field, answers[field.key])) missing.push(field.label)
    }
  }
  return missing
}

/** Câmpuri completate cu valori invalide (format email/telefon, interval note etc.). */
export function invalidValues(sections: FormSection[], answers: Record<string, AnswerValue>): string[] {
  const invalid: string[] = []
  for (const section of sections) {
    for (const field of section.fields) {
      if (field.derived || !isFieldVisible(field, answers)) continue
      if (validateFieldValue(field, answers[field.key] ?? null, answers)) invalid.push(field.label)
    }
  }
  return invalid
}

/** Venitul net/membru dacă depășește pragul (aplicația nu poate fi trimisă), altfel `null`. */
export function incomeOverThreshold(answers: Record<string, AnswerValue>): number | null {
  const perMember = computeIncomePerMember(answers)
  return perMember !== null && perMember >= INCOME_PER_MEMBER_THRESHOLD ? perMember : null
}

/**
 * Motivele pentru care o aplicație completată nu poate fi trimisă, dincolo de
 * câmpurile goale (care apar deja în `missing`): consimțăminte nebifate, valori
 * invalide, venit peste prag.
 */
export function submitBlockers(answers: Record<string, AnswerValue>): string[] {
  const blockers: string[] = []
  for (const section of FORM_SCHEMA) {
    for (const field of section.fields) {
      if (field.requiredTrue && isFieldVisible(field, answers) && answers[field.key] !== true) {
        blockers.push(`Nebifat: ${field.label}`)
      }
    }
  }
  for (const label of invalidValues(FORM_SCHEMA, answers)) blockers.push(`Valoare invalidă: ${label}`)
  const income = incomeOverThreshold(answers)
  if (income !== null) {
    blockers.push(`Venit pe membru ${income} lei ≥ pragul de ${INCOME_PER_MEMBER_THRESHOLD} lei`)
  }
  return blockers
}
