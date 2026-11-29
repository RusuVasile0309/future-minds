import { NextRequest, NextResponse } from "next/server"
import { EmailsService, EmailError } from "@fm/server"
import { requireRole, CAN_MUTATE } from "@/lib/api-auth"
import { sendSchema } from "./schema"
import type { ApiResponse, BulkEmailResult } from "@fm/shared"

// Un lot de 10 emailuri SMTP poate dura câteva secunde.
export const maxDuration = 60

// Email bulk către utilizatori = acțiune cu efect în afara aplicației, rezervată
// SUPER_USER. Clientul trimite în loturi mici ca un request să nu depășească
// timeout-ul funcției serverless.
export async function POST(req: NextRequest): Promise<NextResponse<ApiResponse<BulkEmailResult>>> {
  const guard = await requireRole<BulkEmailResult>(CAN_MUTATE)
  if (!guard.ok) return guard.response

  const parsed = sendSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: parsed.error.issues[0].message, code: 400 }, { status: 400 })
  }

  try {
    const result = await EmailsService.sendToUsers(parsed.data, guard.userId)
    return NextResponse.json({ success: true, data: result })
  } catch (e) {
    const code = e instanceof EmailError ? e.code : 500
    return NextResponse.json({ success: false, error: (e as Error).message, code }, { status: code })
  }
}
