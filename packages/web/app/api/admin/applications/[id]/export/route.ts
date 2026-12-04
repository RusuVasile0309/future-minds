import { NextRequest, NextResponse } from "next/server"
import { ApplicationError, ExportService, StorageError } from "@fm/server"
import { requireRole, CAN_VIEW } from "@/lib/api-auth"
import type { ApiResponse } from "@fm/shared"

// Descarcă toate documentele din R2 și le unește — poate dura câteva secunde.
export const maxDuration = 60

// Generează PDF-ul complet al unei aplicații trimise (răspunsuri + documente ca
// anexe) și întoarce un link semnat de descărcare, cu id-ul aplicației ca nume.
// `?variant=short` → varianta scurtă (date de bază, părinți, situații speciale, scrisori).
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
): Promise<NextResponse<ApiResponse>> {
  const guard = await requireRole(CAN_VIEW)
  if (!guard.ok) return guard.response

  try {
    const variant = req.nextUrl.searchParams.get("variant") === "short" ? "short" : "full"
    const data = await ExportService.applicationPdf(params.id, variant)
    return NextResponse.json({ success: true, data })
  } catch (e) {
    const code = e instanceof ApplicationError || e instanceof StorageError ? e.code : 500
    console.error("[export] PDF aplicație", params.id, e)
    return NextResponse.json({ success: false, error: (e as Error).message, code }, { status: code })
  }
}
