import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { ApplicationsService, ApplicationError } from "@fm/server"
import { requireRole, CAN_MUTATE } from "@/lib/api-auth"
import type { ApiResponse } from "@fm/shared"

const answersSchema = z.object({ answers: z.record(z.string(), z.any()) })

// Corectarea răspunsurilor unei aplicații (orice status) — doar SUPER_USER.
export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
): Promise<NextResponse<ApiResponse>> {
  const guard = await requireRole(CAN_MUTATE)
  if (!guard.ok) return guard.response

  const parsed = answersSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "Date invalide", code: 400 }, { status: 400 })
  }

  try {
    const app = await ApplicationsService.adminUpdateAnswers(params.id, parsed.data.answers)
    console.info(`[admin] răspunsuri modificate appId=${params.id} de userId=${guard.userId}`)
    return NextResponse.json({ success: true, data: app })
  } catch (e) {
    const code = e instanceof ApplicationError ? e.code : 500
    return NextResponse.json({ success: false, error: (e as Error).message, code }, { status: code })
  }
}
