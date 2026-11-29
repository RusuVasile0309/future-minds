import { NextResponse } from "next/server"
import { AnalyticsService } from "@fm/server"
import { requireRole, CAN_VIEW } from "@/lib/api-auth"
import type { ApiResponse } from "@fm/shared"

// Lista tuturor utilizatorilor, cu aplicația din cohorta curentă — ambele roluri de admin.
export async function GET(): Promise<NextResponse<ApiResponse>> {
  const guard = await requireRole(CAN_VIEW)
  if (!guard.ok) return guard.response

  const users = await AnalyticsService.listUsersWithApplication()
  return NextResponse.json({ success: true, data: users })
}
