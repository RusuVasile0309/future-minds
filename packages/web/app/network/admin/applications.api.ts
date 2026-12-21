import { apiRequest } from "../utils/request"
import type {
  AnswerValue,
  Application,
  ApplicationFile,
  ApplicationSummary,
  ApplicationDetail,
  ApplicationStatus,
  EvaluatorScores,
} from "@fm/shared"

export const adminApplicationsApi = {
  list: () => apiRequest<ApplicationSummary[]>("/api/admin/applications"),

  get: (id: string) => apiRequest<ApplicationDetail>(`/api/admin/applications/${id}`),

  setStatus: (id: string, status: ApplicationStatus) =>
    apiRequest<ApplicationDetail>(`/api/admin/applications/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  setEvaluatorScores: (id: string, scores: EvaluatorScores) =>
    apiRequest<ApplicationDetail>(`/api/admin/applications/${id}/scores`, {
      method: "PATCH",
      body: JSON.stringify(scores),
    }),

  // ── Editare (SUPER_USER) ──
  updateAnswers: (id: string, answers: Record<string, AnswerValue>) =>
    apiRequest<Application>(`/api/admin/applications/${id}/answers`, {
      method: "PUT",
      body: JSON.stringify({ answers }),
    }),

  // Upload multipart — fără header JSON, browser-ul setează boundary-ul.
  uploadFile: (id: string, file: File, fieldKey: string) => {
    const fd = new FormData()
    fd.append("file", file)
    fd.append("fieldKey", fieldKey)
    return apiRequest<ApplicationFile>(`/api/admin/applications/${id}/files`, {
      method: "POST",
      body: fd,
      headers: {},
    })
  },

  deleteFile: (id: string, fileId: string) =>
    apiRequest(`/api/admin/applications/${id}/files/${fileId}`, { method: "DELETE" }),

  fileUrl: (id: string, fileId: string) =>
    apiRequest<{ url: string }>(`/api/admin/applications/${id}/files/${fileId}`),

  exportPdf: (id: string, variant: "full" | "short" = "full") =>
    apiRequest<{ url: string; fileName: string }>(
      `/api/admin/applications/${id}/export${variant === "short" ? "?variant=short" : ""}`,
      { method: "POST" }
    ),

  remove: (id: string) => apiRequest(`/api/admin/applications/${id}`, { method: "DELETE" }),
}
