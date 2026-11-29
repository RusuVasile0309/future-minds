"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { AlertTriangle, CheckCircle2, Eye, Loader2, Send } from "lucide-react"
import { emailsApi } from "@/app/network/admin"
import { Modal } from "@/components/ui/modal"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import type { BulkEmailResult, UserWithApplication } from "@fm/shared"

// Trebuie să corespundă cu BULK_EMAIL_BATCH_SIZE din @fm/server (limita rutei).
const BATCH_SIZE = 10
// Brevo free tier: 300 de emailuri pe zi.
const DAILY_LIMIT = 300
const RECENT_MS = 24 * 3_600_000

const PLACEHOLDERS: { token: string; hint: string }[] = [
  { token: "{prenume}", hint: "Prenumele" },
  { token: "{nume}", hint: "Numele de familie" },
  { token: "{procent}", hint: "Procentul de completare" },
  { token: "{campuri_lipsa}", hint: "Lista câmpurilor obligatorii necompletate" },
  { token: "{link}", hint: "Linkul spre formular" },
]

const TEMPLATES: { id: string; label: string; subject: string; body: string }[] = [
  {
    id: "start",
    label: "Reminder: începe aplicația",
    subject: "{prenume}, aplicația ta pentru bursa FutureMinds te așteaptă",
    body: `Bună, {prenume}!

Ți-ai creat cont pe platforma de burse FutureMinds, dar încă nu ți-ai început aplicația.

Înscrierile sunt deschise: completează formularul și încarcă documentele cerute. Poți salva și reveni oricând.

Succes!
Echipa FutureMinds`,
  },
  {
    id: "finish",
    label: "Reminder: finalizează aplicația",
    subject: "{prenume}, mai ai puțin până la trimiterea aplicației",
    body: `Bună, {prenume}!

Ai completat {procent} din aplicația ta pentru bursa FutureMinds, dar încă nu ai trimis-o. Câmpurile obligatorii care îți mai lipsesc:

{campuri_lipsa}

Poți continua de unde ai rămas. Nu uita să apeși „Trimite" la final.

Succes!
Echipa FutureMinds`,
  },
  { id: "blank", label: "Mesaj gol", subject: "", body: "" },
]

type Step = "compose" | "confirm" | "sending" | "done"

function displayName(u: UserWithApplication): string {
  return [u.lastName, u.firstName].filter(Boolean).join(" ") || u.name || u.email || u.id
}

export function BulkEmailDialog({
  open,
  onClose,
  recipients,
}: {
  open: boolean
  onClose: () => void
  recipients: UserWithApplication[]
}) {
  const qc = useQueryClient()
  const [template, setTemplate] = useState("finish")
  const [subject, setSubject] = useState(TEMPLATES[1].subject)
  const [body, setBody] = useState(TEMPLATES[1].body)
  const [includeCta, setIncludeCta] = useState(true)
  const [skipRecent, setSkipRecent] = useState(true)
  const [previewFor, setPreviewFor] = useState<string>("")
  const [preview, setPreview] = useState<{ to: string | null; subject: string; html: string } | null>(null)
  const [busy, setBusy] = useState<"preview" | "test" | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const [step, setStep] = useState<Step>("compose")
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState<BulkEmailResult>({ sent: 0, failed: [], skipped: [] })
  const [fatal, setFatal] = useState<string | null>(null)
  const cancelRef = useRef(false)

  const withEmail = useMemo(() => recipients.filter((u) => u.email), [recipients])
  const recentlyEmailed = useMemo(
    () => withEmail.filter((u) => u.lastEmailedAt && Date.now() - new Date(u.lastEmailedAt).getTime() < RECENT_MS),
    [withEmail]
  )
  const targets = useMemo(() => {
    if (!skipRecent) return withEmail
    const recent = new Set(recentlyEmailed.map((u) => u.id))
    return withEmail.filter((u) => !recent.has(u.id))
  }, [withEmail, recentlyEmailed, skipRecent])

  // La fiecare deschidere: înapoi la compunere, previzualizare pentru primul destinatar.
  useEffect(() => {
    if (!open) return
    setStep("compose")
    setPreview(null)
    setNotice(null)
    setFatal(null)
    setPreviewFor(withEmail[0]?.id ?? "")
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  function pickTemplate(id: string) {
    const t = TEMPLATES.find((x) => x.id === id)!
    setTemplate(id)
    setSubject(t.subject)
    setBody(t.body)
    setPreview(null)
  }

  function insert(token: string) {
    setBody((b) => (b.endsWith("\n") || !b ? b + token : `${b} ${token}`))
    setPreview(null)
  }

  const canSend = subject.trim() !== "" && body.trim() !== "" && targets.length > 0

  async function runPreview() {
    if (!previewFor) return
    setBusy("preview")
    setNotice(null)
    const res = await emailsApi.preview({ userId: previewFor, subject, body, includeCta })
    setBusy(null)
    if (res.success) setPreview(res.data!)
    else setNotice({ ok: false, text: res.error })
  }

  async function runTest() {
    if (!previewFor) return
    setBusy("test")
    setNotice(null)
    const res = await emailsApi.sendTest({ userId: previewFor, subject, body, includeCta })
    setBusy(null)
    setNotice(res.success ? { ok: true, text: `Email de test trimis la ${res.data!.to}.` } : { ok: false, text: res.error })
  }

  async function send() {
    cancelRef.current = false
    setStep("sending")
    setProgress(0)
    setFatal(null)
    const acc: BulkEmailResult = {
      sent: 0,
      failed: [],
      skipped: recipients.filter((u) => !u.email).map((u) => ({ userId: u.id, reason: "Fără adresă de email" })),
    }
    const ids = targets.map((u) => u.id)
    for (let i = 0; i < ids.length; i += BATCH_SIZE) {
      if (cancelRef.current) break
      const batch = ids.slice(i, i + BATCH_SIZE)
      const res = await emailsApi.send({ userIds: batch, subject, body, includeCta })
      if (!res.success) {
        setFatal(res.error)
        break
      }
      acc.sent += res.data!.sent
      acc.failed.push(...res.data!.failed)
      acc.skipped.push(...res.data!.skipped)
      setProgress(Math.min(ids.length, i + batch.length))
      setResult({ ...acc })
    }
    setResult({ ...acc })
    setStep("done")
    qc.invalidateQueries({ queryKey: ["admin", "users"] })
    qc.invalidateQueries({ queryKey: ["admin", "analytics"] })
  }

  const sending = step === "sending"

  return (
    <Modal
      open={open}
      onClose={() => (sending ? undefined : onClose())}
      title="Trimite email"
      description={`${withEmail.length} destinatari cu adresă de email${
        recipients.length > withEmail.length ? ` (${recipients.length - withEmail.length} fără email, omiși)` : ""
      }`}
      className="max-w-3xl"
    >
      {step === "compose" ? (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-1.5">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                onClick={() => pickTemplate(t.id)}
                className={cn(
                  "rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
                  template === t.id
                    ? "bg-brand-deep text-white dark:bg-primary dark:text-brand-deep"
                    : "bg-secondary text-muted-foreground hover:text-foreground"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <Label htmlFor="bulk-subject">Subiect</Label>
            <Input
              id="bulk-subject"
              value={subject}
              maxLength={200}
              onChange={(e) => {
                setSubject(e.target.value)
                setPreview(null)
              }}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="bulk-body">Mesaj</Label>
            <Textarea
              id="bulk-body"
              value={body}
              rows={11}
              maxLength={10_000}
              onChange={(e) => {
                setBody(e.target.value)
                setPreview(null)
              }}
            />
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <span>Inserează:</span>
              {PLACEHOLDERS.map((p) => (
                <button
                  key={p.token}
                  type="button"
                  title={p.hint}
                  onClick={() => insert(p.token)}
                  className="rounded-md bg-secondary px-2 py-1 font-mono text-foreground hover:bg-secondary/70"
                >
                  {p.token}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeCta}
                onChange={(e) => {
                  setIncludeCta(e.target.checked)
                  setPreview(null)
                }}
                className="size-4 accent-primary"
              />
              Adaugă butonul „Continuă aplicația”
            </label>
            {recentlyEmailed.length ? (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={skipRecent}
                  onChange={(e) => setSkipRecent(e.target.checked)}
                  className="size-4 accent-primary"
                />
                Omite cei care au primit un email în ultimele 24 de ore ({recentlyEmailed.length})
              </label>
            ) : null}
          </div>

          <div className="rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">Previzualizează pentru:</span>
              <select
                value={previewFor}
                onChange={(e) => {
                  setPreviewFor(e.target.value)
                  setPreview(null)
                }}
                className="h-9 max-w-[16rem] rounded-lg border border-input bg-background px-2 text-sm"
              >
                {withEmail.slice(0, 200).map((u) => (
                  <option key={u.id} value={u.id}>
                    {displayName(u)}
                  </option>
                ))}
              </select>
              <Button size="sm" variant="secondary" onClick={runPreview} disabled={!previewFor || busy !== null}>
                {busy === "preview" ? <Loader2 className="animate-spin" /> : <Eye />} Previzualizează
              </Button>
              <Button size="sm" variant="secondary" onClick={runTest} disabled={!previewFor || busy !== null || !canSend}>
                {busy === "test" ? <Loader2 className="animate-spin" /> : <Send />} Trimite-mi un test
              </Button>
            </div>
            {notice ? (
              <p className={cn("mt-3 text-sm", notice.ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive")}>
                {notice.text}
              </p>
            ) : null}
            {preview ? (
              <div className="mt-4">
                <p className="text-xs text-muted-foreground">
                  Către <span className="text-foreground">{preview.to ?? "-"}</span> · Subiect:{" "}
                  <span className="text-foreground">{preview.subject}</span>
                </p>
                <iframe
                  title="Previzualizare email"
                  srcDoc={preview.html}
                  sandbox=""
                  className="mt-2 h-96 w-full rounded-lg border border-border bg-white"
                />
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Anulează
            </Button>
            <Button onClick={() => setStep("confirm")} disabled={!canSend}>
              Continuă ({targets.length})
            </Button>
          </div>
        </div>
      ) : null}

      {step === "confirm" ? (
        <div className="space-y-4">
          <p className="text-sm">
            Trimiți <strong>„{subject}”</strong> la <strong>{targets.length}</strong>{" "}
            {targets.length === 1 ? "utilizator" : "utilizatori"}. Emailurile trimise nu pot fi retrase.
          </p>
          {targets.length > DAILY_LIMIT ? (
            <p className="flex gap-2 rounded-xl bg-amber-100 p-3 text-sm text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              Planul gratuit Brevo permite {DAILY_LIMIT} de emailuri pe zi. Peste limită, restul vor eșua; filtrează
              lista sau trimite în zile diferite.
            </p>
          ) : null}
          <ul className="max-h-48 overflow-y-auto rounded-xl border border-border p-3 text-sm text-muted-foreground">
            {targets.slice(0, 100).map((u) => (
              <li key={u.id}>
                {displayName(u)} · {u.email}
              </li>
            ))}
            {targets.length > 100 ? <li>… și încă {targets.length - 100}</li> : null}
          </ul>
          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" onClick={() => setStep("compose")}>
              Înapoi
            </Button>
            <Button onClick={send}>
              <Send /> Trimite acum
            </Button>
          </div>
        </div>
      ) : null}

      {step === "sending" || step === "done" ? (
        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between text-sm">
              <span>{step === "sending" ? "Se trimite…" : "Gata"}</span>
              <span className="tabular-nums text-muted-foreground">
                {progress} / {targets.length}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${targets.length ? (progress / targets.length) * 100 : 0}%` }}
              />
            </div>
          </div>

          {step === "done" ? (
            <div className="space-y-2 text-sm">
              <p className="flex items-center gap-2">
                <CheckCircle2 className="size-4 text-emerald-600" /> {result.sent} trimise
              </p>
              {result.failed.length ? (
                <div className="text-destructive">
                  <p>{result.failed.length} eșuate:</p>
                  <ul className="mt-1 max-h-32 overflow-y-auto text-xs">
                    {result.failed.map((f) => (
                      <li key={f.userId}>
                        {f.email}: {f.error}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {result.skipped.length ? (
                <p className="text-muted-foreground">{result.skipped.length} omiși (fără email / inexistenți)</p>
              ) : null}
              {progress < targets.length && !fatal ? (
                <p className="text-muted-foreground">Oprit manual după {progress} destinatari.</p>
              ) : null}
            </div>
          ) : null}
          {fatal ? <p className="text-sm text-destructive">Trimitere oprită: {fatal}</p> : null}

          <div className="flex justify-end gap-2">
            {step === "sending" ? (
              <Button variant="secondary" onClick={() => (cancelRef.current = true)}>
                Oprește
              </Button>
            ) : (
              <Button onClick={onClose}>Închide</Button>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  )
}
