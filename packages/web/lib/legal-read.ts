"use client"

import { useCallback, useEffect, useState } from "react"

/**
 * Evidența „documentul a fost parcurs până la final", ținută în localStorage.
 * Modalul din formular marchează documentul când utilizatorul ajunge cu scroll-ul
 * la capăt; formularul reacționează prin evenimentul `LEGAL_READ_EVENT` (aceeași
 * filă) sau `storage` (alte file). Cheia include versiunea documentului: dacă
 * textul se schimbă, candidatul trebuie să-l parcurgă din nou. Cheia include și
 * id-ul aplicației: o aplicație nouă (ex. după ștergerea celei vechi) cere
 * parcurgerea din nou, chiar și în același browser.
 *
 * Este o garanție de UX, nu una criptografică: nu putem dovedi server-side
 * că cineva a citit un text, doar că a fost pus să ajungă la final.
 */
export const LEGAL_DOCS = [
  { id: "confidentialitate", href: "/confidentialitate", label: "Politica de confidențialitate (GDPR)", version: "2026-11-11" },
  { id: "consimtaminte", href: "/consimtaminte", label: "Declarația de consimțământ", version: "2026-11-26" },
] as const

const LEGAL_READ_EVENT = "fm:legal-read"

export type LegalDocId = (typeof LEGAL_DOCS)[number]["id"]

const keyOf = (appId: string, doc: (typeof LEGAL_DOCS)[number]) =>
  `fm:legal-read:${appId}:${doc.id}:${doc.version}`

export function markLegalDocRead(appId: string, id: LegalDocId) {
  const doc = LEGAL_DOCS.find((d) => d.id === id)
  if (!doc) return
  const key = keyOf(appId, doc)
  try {
    localStorage.setItem(key, "1")
  } catch {
    // localStorage indisponibil (mod privat etc.) — starea rămâne doar în memorie, mai jos.
  }
  memoryRead.add(key)
  window.dispatchEvent(new Event(LEGAL_READ_EVENT))
}

// Fallback când localStorage nu e disponibil: ține starea pe durata paginii.
const memoryRead = new Set<string>()

function readState(appId: string): Record<LegalDocId, boolean> {
  const state = {} as Record<LegalDocId, boolean>
  for (const doc of LEGAL_DOCS) {
    const key = keyOf(appId, doc)
    try {
      state[doc.id] = memoryRead.has(key) || localStorage.getItem(key) === "1"
    } catch {
      state[doc.id] = memoryRead.has(key)
    }
  }
  return state
}

/** Starea „citit" a documentelor pentru o aplicație, reactivă la parcurgerea lor în alte file. */
export function useLegalDocsRead(appId: string) {
  const [read, setRead] = useState<Record<LegalDocId, boolean>>(() =>
    Object.fromEntries(LEGAL_DOCS.map((d) => [d.id, false])) as Record<LegalDocId, boolean>,
  )

  const refresh = useCallback(() => setRead(readState(appId)), [appId])

  useEffect(() => {
    refresh()
    window.addEventListener(LEGAL_READ_EVENT, refresh)
    window.addEventListener("storage", refresh)
    return () => {
      window.removeEventListener(LEGAL_READ_EVENT, refresh)
      window.removeEventListener("storage", refresh)
    }
  }, [refresh])

  return { read, allRead: LEGAL_DOCS.every((d) => read[d.id]) }
}
