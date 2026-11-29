"use client"

import { useQuery } from "@tanstack/react-query"
import { analyticsApi } from "./analytics.api"

export const ANALYTICS_KEY = ["admin", "analytics"]

export function useAnalytics() {
  return useQuery({
    queryKey: ANALYTICS_KEY,
    queryFn: async () => {
      const res = await analyticsApi.overview()
      if (!res.success) throw new Error(res.error)
      return res.data!
    },
  })
}
