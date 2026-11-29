import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { AnalyticsDashboard } from "@/components/admin/analytics/analytics-dashboard"

export const metadata: Metadata = { title: "Analytics" }

export default async function AdminAnalyticsPage() {
  // Analytics e doar pentru SUPER_USER; un ADMIN e trimis înapoi la panou.
  const session = await auth()
  if (session?.role !== "SUPER_USER") redirect("/admin")

  return (
    <div className="container py-12">
      <p className="eyebrow">Portal admin</p>
      <h1 className="display-title mt-4 text-3xl sm:text-4xl">Analytics</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground">
        Cum avansează înscrierile în cohorta curentă: cine e aproape gata și ce îi lipsește, unde se opresc
        candidații și cine a trimis.
      </p>
      <div className="mt-10">
        <AnalyticsDashboard />
      </div>
    </div>
  )
}
