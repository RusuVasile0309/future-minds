import { z } from "zod"
import { BULK_EMAIL_BATCH_SIZE } from "@fm/server"

const message = {
  subject: z.string().trim().min(1, "Subiectul e obligatoriu").max(200, "Subiect prea lung"),
  body: z.string().trim().min(1, "Mesajul e obligatoriu").max(10_000, "Mesaj prea lung"),
  includeCta: z.boolean(),
}

export const sendSchema = z.object({
  ...message,
  userIds: z.array(z.string().min(1)).min(1, "Niciun destinatar").max(BULK_EMAIL_BATCH_SIZE),
})

// Previzualizare / test: mesajul randat cu datele unui destinatar.
export const singleSchema = z.object({ ...message, userId: z.string().min(1) })
