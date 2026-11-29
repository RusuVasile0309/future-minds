import { sql } from "../../database/db"
import { AnalyticsService } from "../analytics/analytics.service"
import { renderBulkHtml, renderBulkText, renderSubject, sendBulkMessage } from "../../lib/bulk-email"
import type { BulkEmailInput, BulkEmailResult } from "@fm/shared"

/** Câți destinatari acceptă un singur request (clientul trimite în loturi). */
export const BULK_EMAIL_BATCH_SIZE = 10

export class EmailError extends Error {
  constructor(
    message: string,
    public code: number = 400
  ) {
    super(message)
    this.name = "EmailError"
  }
}

function validate(input: BulkEmailInput) {
  if (!input.subject.trim()) throw new EmailError("Subiectul e obligatoriu.")
  if (!input.body.trim()) throw new EmailError("Mesajul e obligatoriu.")
  if (input.userIds.length === 0) throw new EmailError("Niciun destinatar.")
  if (input.userIds.length > BULK_EMAIL_BATCH_SIZE) {
    throw new EmailError(`Maximum ${BULK_EMAIL_BATCH_SIZE} destinatari per request.`)
  }
}

async function log(entry: {
  userId: string | null
  email: string
  subject: string
  sentBy: string
  status: "sent" | "failed"
  error?: string
}): Promise<void> {
  // Best-effort: un jurnal lipsă (migrarea 014 nerulată) nu blochează trimiterea.
  try {
    await sql`
      INSERT INTO email_log (user_id, email, subject, sent_by, status, error)
      VALUES (${entry.userId}, ${entry.email}, ${entry.subject}, ${entry.sentBy}, ${entry.status}, ${entry.error ?? null})
    `
  } catch (e) {
    console.warn("[emails] Nu am putut scrie în email_log:", (e as Error).message)
  }
}

export class EmailsService {
  /**
   * Trimite mesajul personalizat fiecărui utilizator, secvențial (un singur
   * transport SMTP). Destinatarii sunt ID-uri de utilizator, nu adrese libere,
   * deci panoul nu poate trimite în afara bazei de utilizatori.
   */
  static async sendToUsers(input: BulkEmailInput, sentBy: string): Promise<BulkEmailResult> {
    validate(input)
    const ctx = await AnalyticsService.recipientContext(input.userIds)
    const result: BulkEmailResult = { sent: 0, failed: [], skipped: [] }

    for (const userId of input.userIds) {
      const v = ctx.get(userId)
      if (!v) {
        result.skipped.push({ userId, reason: "Utilizator inexistent" })
        continue
      }
      if (!v.email) {
        result.skipped.push({ userId, reason: "Fără adresă de email" })
        continue
      }
      const subject = renderSubject(input.subject, v)
      try {
        await sendBulkMessage({
          to: v.email,
          subject,
          html: renderBulkHtml(input.body, v, input.includeCta),
          text: renderBulkText(input.body, v, input.includeCta),
        })
        result.sent++
        await log({ userId, email: v.email, subject, sentBy, status: "sent" })
      } catch (e) {
        const error = (e as Error).message ?? "Eroare la trimitere"
        console.error(`[emails] EȘEC bulk → userId=${userId}: ${error}`)
        result.failed.push({ userId, email: v.email, error })
        await log({ userId, email: v.email, subject, sentBy, status: "failed", error })
        // SMTP neconfigurat: inutil să mai încercăm restul lotului.
        if (error.startsWith("SMTP neconfigurat")) throw new EmailError(error, 503)
      }
    }
    return result
  }

  /** Previzualizarea exactă (subiect + HTML) pentru un destinatar. */
  static async preview(input: Omit<BulkEmailInput, "userIds"> & { userId: string }) {
    const ctx = await AnalyticsService.recipientContext([input.userId])
    const v = ctx.get(input.userId)
    if (!v) throw new EmailError("Utilizator inexistent", 404)
    return {
      to: v.email,
      subject: renderSubject(input.subject, v),
      html: renderBulkHtml(input.body, v, input.includeCta),
    }
  }

  /** Trimite adminului un email de test, personalizat cu datele unui destinatar ales. */
  static async sendTest(input: Omit<BulkEmailInput, "userIds"> & { userId: string }, adminId: string) {
    const [admin] = await sql`SELECT email FROM users WHERE id = ${adminId}`
    const to = (admin?.email as string | null) ?? null
    if (!to) throw new EmailError("Contul tău nu are adresă de email.")
    const ctx = await AnalyticsService.recipientContext([input.userId])
    const v = ctx.get(input.userId)
    if (!v) throw new EmailError("Utilizator inexistent", 404)
    const subject = `[TEST] ${renderSubject(input.subject, v)}`
    try {
      await sendBulkMessage({
        to,
        subject,
        html: renderBulkHtml(input.body, v, input.includeCta),
        text: renderBulkText(input.body, v, input.includeCta),
      })
    } catch (e) {
      throw new EmailError((e as Error).message ?? "Eroare la trimitere", 502)
    }
    return { to }
  }
}
