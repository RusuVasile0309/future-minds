import { NextResponse } from "next/server"
import { AnalyticsService } from "@fm/server"
import { requireRole, SUPER_USER_ONLY } from "@/lib/api-auth"
import type { ApiResponse } from "@fm/shared"

// Statistici agregate pentru cohorta curentă — doar SUPER_USER.
export async function GET(): Promise<NextResponse<ApiResponse>> {
  const guard = await requireRole(SUPER_USER_ONLY)
  if (!guard.ok) return guard.response

  const overview = await AnalyticsService.overview()
  return NextResponse.json({ success: true, data: overview })
}
