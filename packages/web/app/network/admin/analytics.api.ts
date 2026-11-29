import { apiRequest } from "../utils/request"
import type { AnalyticsOverview, BulkEmailInput, BulkEmailResult } from "@fm/shared"

type SingleEmailInput = Omit<BulkEmailInput, "userIds"> & { userId: string }

export const analyticsApi = {
  overview: () => apiRequest<AnalyticsOverview>("/api/admin/analytics"),
}

export const emailsApi = {
  send: (input: BulkEmailInput) =>
    apiRequest<BulkEmailResult>("/api/admin/emails", { method: "POST", body: JSON.stringify(input) }),

  preview: (input: SingleEmailInput) =>
    apiRequest<{ to: string | null; subject: string; html: string }>("/api/admin/emails/preview", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  sendTest: (input: SingleEmailInput) =>
    apiRequest<{ to: string }>("/api/admin/emails/test", { method: "POST", body: JSON.stringify(input) }),
}
