import { NextRequest, NextResponse } from "next/server"
import { EmailsService, EmailError } from "@fm/server"
import { requireRole, CAN_MUTATE } from "@/lib/api-auth"
import { singleSchema } from "../schema"
import type { ApiResponse } from "@fm/shared"

// Trimite un email de test doar către adminul conectat.
export async function POST(req: NextRequest): Promise<NextResponse<ApiResponse>> {
  const guard = await requireRole(CAN_MUTATE)
  if (!guard.ok) return guard.response

  const parsed = singleSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: parsed.error.issues[0].message, code: 400 }, { status: 400 })
  }

  try {
    return NextResponse.json({ success: true, data: await EmailsService.sendTest(parsed.data, guard.userId) })
  } catch (e) {
    const code = e instanceof EmailError ? e.code : 500
    return NextResponse.json({ success: false, error: (e as Error).message, code }, { status: code })
  }
}
