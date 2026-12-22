"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Clock } from "lucide-react"
import { APPLICATION_DEADLINE } from "@fm/shared"
import { cn } from "@/lib/utils"

const pad = (n: number) => String(n).padStart(2, "0")

function remaining(now: number) {
  const ms = Math.max(0, APPLICATION_DEADLINE.getTime() - now)
  const total = Math.floor(ms / 1000)
  return {
    done: ms === 0,
    days: Math.floor(total / 86_400),
    hours: Math.floor((total % 86_400) / 3_600),
    minutes: Math.floor((total % 3_600) / 60),
    seconds: total % 60,
  }
}

/**
 * Numărătoare inversă până la termenul-limită al înscrierilor. Se randează doar
 * pe client (evită nepotrivirea de hidratare a secundelor). La zero, reîmprospătează
 * pagina ca serverul să ascundă butoanele de aplicare (înscrierile se închid).
 */
export function DeadlineCountdown({ className }: { className?: string }) {
  const router = useRouter()
  const [now, setNow] = useState<number | null>(null)

  useEffect(() => {
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const left = now === null ? null : remaining(now)

  useEffect(() => {
    if (left?.done) router.refresh()
  }, [left?.done, router])

  if (left?.done) {
    return (
      <p className={cn("text-center text-sm font-medium text-muted-foreground sm:text-left", className)}>
        Înscrierile s-au închis.
      </p>
    )
  }

  const units = [
    { label: "zile", value: left ? String(left.days) : "–" },
    { label: "ore", value: left ? pad(left.hours) : "––" },
    { label: "min", value: left ? pad(left.minutes) : "––" },
    { label: "sec", value: left ? pad(left.seconds) : "––" },
  ]

  return (
    <div
      className={cn(
        // Pe mobil: centrat, eticheta deasupra cutiilor; de la `sm` în sus: pe un rând, aliniat stânga.
        "flex flex-col items-center gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4",
        className
      )}
      role="timer"
      aria-live="off"
    >
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        <Clock className="size-4 shrink-0 text-primary" />
        Înscrierile se închid în
      </span>
      <div className="flex items-center gap-1.5">
        {units.map((u) => (
          <div
            key={u.label}
            className="flex min-w-[3.25rem] flex-col items-center rounded-lg border border-border bg-card px-2 py-1.5 shadow-sm"
          >
            <span className="font-mono text-lg font-semibold tabular-nums leading-none text-foreground">{u.value}</span>
            <span className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">{u.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
