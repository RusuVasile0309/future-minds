"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { adminApplicationsApi } from "./applications.api"
import type { AnswerValue, ApplicationStatus, EvaluatorScores } from "@fm/shared"

const LIST_KEY = ["admin", "applications"]
const detailKey = (id: string) => ["admin", "application", id]

export function useCandidates() {
  return useQuery({
    queryKey: LIST_KEY,
    queryFn: async () => {
      const res = await adminApplicationsApi.list()
      if (!res.success) throw new Error(res.error)
      return res.data!
    },
  })
}

export function useCandidate(id: string) {
  return useQuery({
    queryKey: detailKey(id),
    queryFn: async () => {
      const res = await adminApplicationsApi.get(id)
      if (!res.success) throw new Error(res.error)
      return res.data!
    },
  })
}

export function useUpdateCandidateStatus(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (status: ApplicationStatus) => adminApplicationsApi.setStatus(id, status),
    onSuccess: (res) => {
      if (!res.success) return
      qc.invalidateQueries({ queryKey: detailKey(id) })
      qc.invalidateQueries({ queryKey: LIST_KEY })
    },
  })
}

export function useDeleteApplication() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApplicationsApi.remove(id),
    onSuccess: (res, id) => {
      if (!res.success) return
      qc.removeQueries({ queryKey: detailKey(id) })
      qc.invalidateQueries({ queryKey: LIST_KEY })
    },
  })
}

export function useSetEvaluatorScores(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (scores: EvaluatorScores) => adminApplicationsApi.setEvaluatorScores(id, scores),
    onSuccess: (res) => {
      if (!res.success) return
      qc.invalidateQueries({ queryKey: detailKey(id) })
    },
  })
}

// ── Editarea aplicației de către SUPER_USER ──────────────────────────────────

export function useAdminUpdateAnswers(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (answers: Record<string, AnswerValue>) => adminApplicationsApi.updateAnswers(id, answers),
    onSuccess: (res) => {
      if (!res.success) return
      qc.invalidateQueries({ queryKey: detailKey(id) })
      qc.invalidateQueries({ queryKey: LIST_KEY })
    },
  })
}

export function useAdminUploadFile(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ file, fieldKey }: { file: File; fieldKey: string }) =>
      adminApplicationsApi.uploadFile(id, file, fieldKey),
    onSuccess: (res) => {
      if (!res.success) return
      qc.invalidateQueries({ queryKey: detailKey(id) })
      qc.invalidateQueries({ queryKey: LIST_KEY })
    },
  })
}

export function useAdminDeleteFile(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (fileId: string) => adminApplicationsApi.deleteFile(id, fileId),
    onSuccess: (res) => {
      if (!res.success) return
      qc.invalidateQueries({ queryKey: detailKey(id) })
      qc.invalidateQueries({ queryKey: LIST_KEY })
    },
  })
}
