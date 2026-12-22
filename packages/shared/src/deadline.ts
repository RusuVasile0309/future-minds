/**
 * Termenul-limită al înscrierilor din ediția curentă — sursă unică pentru server
 * (blocarea trimiterii) și site (countdown, mesaje). Ora României (EET, UTC+2).
 */
export const APPLICATION_DEADLINE_ISO = "2026-12-23T23:59:00+02:00"
export const APPLICATION_DEADLINE = new Date(APPLICATION_DEADLINE_ISO)

/** Termenul a trecut? (după 23:59, înscrierile se închid automat) */
export function isPastApplicationDeadline(now: Date = new Date()): boolean {
  return now.getTime() >= APPLICATION_DEADLINE.getTime()
}
