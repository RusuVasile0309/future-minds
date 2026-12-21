import { sql } from "../../database/db"
import { getObject, getSignedUrl, putObject } from "../../lib/storage"
import { ApplicationsService, ApplicationError, deriveFullName } from "../applications/applications.service"
import { annexFieldKeys, buildApplicationPdf, type AnnexInput, type PdfVariant } from "./application-pdf"

// Exportul PDF se scrie în R2 (nu se trimite direct în răspuns): poate avea zeci
// de MB cu tot cu poze, peste limita de răspuns a funcțiilor serverless. Cheia e
// fixă per aplicație și variantă, deci un export nou îl suprascrie pe cel vechi și
// se șterge odată cu aplicația.
export const exportFileNameOf = (applicationId: string, variant: PdfVariant) =>
  variant === "short" ? `${applicationId}-scurt.pdf` : `${applicationId}.pdf`
export const exportKeyOf = (applicationId: string, variant: PdfVariant) => `exports/${exportFileNameOf(applicationId, variant)}`

// Numele cu care se descarcă PDF-ul: numele candidatului (ASCII, fără diacritice —
// e pus în Content-Disposition), ex. „Popescu_Ion.pdf" / „Popescu_Ion-scurt.pdf".
// Fără nume utilizabil, rămâne id-ul aplicației. Cheia din R2 rămâne după id.
export function exportDownloadNameOf(fullName: string, applicationId: string, variant: PdfVariant): string {
  const slug = fullName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
  const base = slug || applicationId
  return variant === "short" ? `${base}-scurt.pdf` : `${base}.pdf`
}

// Câte fișiere descărcăm din R2 în paralel.
const DOWNLOAD_CONCURRENCY = 4

export class ExportService {
  /** Generează PDF-ul unei aplicații trimise și întoarce un link de descărcare (valabil 5 min). */
  static async applicationPdf(id: string, variant: PdfVariant = "full"): Promise<{ url: string; fileName: string }> {
    const detail = await ApplicationsService.getDetail(id)
    if (!detail) throw new ApplicationError("Aplicația nu există", 404)
    if (detail.status === "draft") throw new ApplicationError("Doar aplicațiile trimise se pot exporta", 400)

    const rows = await sql`SELECT id, storage_key FROM application_files WHERE application_id = ${id}`
    const keyById = new Map(rows.map((r) => [r.id as string, r.storage_key as string]))

    // Varianta scurtă descarcă doar fișierele care apar în ea (scrisorile).
    const annexKeys = annexFieldKeys(variant)
    const files = annexKeys ? detail.files.filter((f) => annexKeys.has(f.fieldKey)) : detail.files
    const annexes: AnnexInput[] = new Array(files.length)
    let next = 0
    const worker = async () => {
      while (next < files.length) {
        const i = next++
        const file = files[i]
        const key = keyById.get(file.id)
        // Un fișier care nu se poate citi devine o pagină explicativă, nu blochează exportul.
        const bytes = key ? await getObject(key).catch(() => null) : null
        annexes[i] = { file, bytes }
      }
    }
    await Promise.all(Array.from({ length: DOWNLOAD_CONCURRENCY }, worker))

    const fullName = deriveFullName(detail.answers, {
      u_last: detail.applicant.lastName,
      u_first: detail.applicant.firstName,
      email: detail.applicant.email,
    })
    const pdf = await buildApplicationPdf(detail, fullName, annexes, variant)

    const key = exportKeyOf(id, variant)
    const fileName = exportDownloadNameOf(fullName, id, variant)
    await putObject(key, pdf, "application/pdf")
    return { url: await getSignedUrl(key, 300, fileName), fileName }
  }
}
