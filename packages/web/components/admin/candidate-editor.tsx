"use client"

import { useRef, useState } from "react"
import { Check, FileText, Loader2, Trash2, Upload, X } from "lucide-react"
import { useAdminDeleteFile, useAdminUpdateAnswers, useAdminUploadFile } from "@/app/network/admin"
import { Button } from "@/components/ui/button"
import { FieldInput } from "@/components/apply/field-input"
import { FieldRow, isFieldDisabled } from "@/components/apply/application-form"
import { clearDependentAnswers } from "@/lib/content/form-options"
import {
  ADMIN_EXTRA_FILE_KEY,
  ADMIN_EXTRA_FILE_LABEL,
  applyCnpBirthDate,
  applyComputedFields,
  applyParentRules,
  fieldForAnswers,
  isFieldVisible,
  validateFieldValue,
} from "@fm/shared"
import type { AnswerValue, ApplicationDetail, ApplicationFile } from "@fm/shared"

// Consimțămintele sunt declarațiile candidatului — comisia nu le modifică.
const NON_EDITABLE_SECTIONS = new Set(["consent"])

// Modul de editare al aplicației unui candidat (doar SUPER_USER): răspunsurile se
// modifică local și se salvează deodată; documentele se adaugă/șterg imediat.
export function CandidateEditor({ detail, onClose }: { detail: ApplicationDetail; onClose: () => void }) {
  const save = useAdminUpdateAnswers(detail.id)
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(() => ({ ...detail.answers }))
  const [dirty, setDirty] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Aceeași logică de actualizare ca formularul elevului (cascade, câmpuri derivate).
  const update = (key: string, v: AnswerValue) => {
    setAnswers((a) => {
      const next = { ...a, [key]: v }
      clearDependentAnswers(next, key)
      applyComputedFields(next)
      applyCnpBirthDate(next)
      applyParentRules(next)
      return next
    })
    setDirty(true)
    setSaved(false)
  }

  async function onSave() {
    setError(null)
    const res = await save.mutateAsync(answers)
    if (res.success) {
      setDirty(false)
      setSaved(true)
    } else {
      setError(res.error)
    }
  }

  function onCancel() {
    if (dirty && !confirm("Renunți la modificările nesalvate?")) return
    onClose()
  }

  const filesByField = (key: string) => detail.files.filter((f) => f.fieldKey === key)

  return (
    <div className="mt-6 space-y-6 pb-24">
      <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm text-foreground">
        Editezi aplicația candidatului. Răspunsurile se salvează cu butonul de jos; documentele se încarcă și se
        șterg imediat. Câmpurile obligatorii nu sunt impuse, dar valorile cu format invalid sunt respinse.
      </div>

      {detail.sections
        .filter((s) => !NON_EDITABLE_SECTIONS.has(s.id))
        .map((section) => (
          <div key={section.id} className="rounded-2xl border border-border bg-card p-6 sm:p-8">
            <h2 className="font-serif text-lg font-medium">{section.title}</h2>
            <div className="mt-6 grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-12 sm:gap-y-7 lg:gap-x-6">
              {section.fields
                .filter((field) => !field.derived && isFieldVisible(field, answers))
                .map((f) => fieldForAnswers(f, answers))
                .map((field) => {
                  const value = answers[field.key] ?? null
                  return (
                    <FieldRow key={field.id} field={field} error={validateFieldValue(field, value, answers)}>
                      {field.type === "file" ? (
                        <AdminFileField
                          applicationId={detail.id}
                          fieldKey={field.key}
                          files={filesByField(field.key)}
                          accept={field.validation?.fileTypes}
                        />
                      ) : (
                        <FieldInput
                          field={field}
                          value={value}
                          onChange={(v) => update(field.key, v)}
                          files={[]}
                          answers={answers}
                          disabled={isFieldDisabled(field, answers)}
                        />
                      )}
                    </FieldRow>
                  )
                })}
            </div>
          </div>
        ))}

      {/* Documente suplimentare, fără câmp corespondent în formular */}
      <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
        <h2 className="font-serif text-lg font-medium">{ADMIN_EXTRA_FILE_LABEL}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Alte documente pentru dosarul candidatului (ex. adeverințe primite ulterior).
        </p>
        <div className="mt-4">
          <AdminFileField
            applicationId={detail.id}
            fieldKey={ADMIN_EXTRA_FILE_KEY}
            files={filesByField(ADMIN_EXTRA_FILE_KEY)}
          />
        </div>
      </div>

      {/* Bara de salvare, fixată jos */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur">
        <div className="container flex flex-wrap items-center justify-end gap-3 py-3">
          {error ? <span className="mr-auto text-sm text-destructive">{error}</span> : null}
          {saved && !dirty ? (
            <span className="inline-flex items-center gap-1.5 text-sm text-emerald-600 dark:text-emerald-500">
              <Check className="size-4" /> Salvat
            </span>
          ) : null}
          <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
            <X className="size-4" /> {dirty ? "Renunță" : "Închide editarea"}
          </Button>
          <Button type="button" size="sm" onClick={onSave} disabled={!dirty || save.isPending}>
            {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
            Salvează modificările
          </Button>
        </div>
      </div>
    </div>
  )
}

function AdminFileField({
  applicationId,
  fieldKey,
  files,
  accept,
}: {
  applicationId: string
  fieldKey: string
  files: ApplicationFile[]
  accept?: string[]
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const upload = useAdminUploadFile(applicationId)
  const del = useAdminDeleteFile(applicationId)
  const [error, setError] = useState<string | null>(null)

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files
    if (!picked || picked.length === 0) return
    setError(null)
    for (const file of Array.from(picked)) {
      const res = await upload.mutateAsync({ file, fieldKey })
      if (!res.success) {
        setError(res.error)
        break
      }
    }
    if (inputRef.current) inputRef.current.value = ""
  }

  async function onDelete(file: ApplicationFile) {
    if (!confirm(`Ștergi definitiv documentul „${file.fileName}"?`)) return
    setError(null)
    const res = await del.mutateAsync(file.id)
    if (!res.success) setError(res.error)
  }

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={onPick}
        accept={accept?.map((t) => `.${t}`).join(",")}
      />
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={upload.isPending}
        onClick={() => inputRef.current?.click()}
      >
        {upload.isPending ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
        Adaugă documente
      </Button>

      {files.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {files.map((f) => (
            <li
              key={f.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/30 px-3 py-2 text-sm"
            >
              <span className="flex min-w-0 items-center gap-2">
                <FileText className="size-4 shrink-0 text-primary" />
                <span className="truncate">{f.fileName}</span>
              </span>
              <button
                type="button"
                onClick={() => onDelete(f)}
                disabled={del.isPending}
                className="rounded p-1 text-muted-foreground hover:text-destructive disabled:opacity-50"
                aria-label="Șterge documentul"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? <p className="mt-2 text-sm text-destructive">{error}</p> : null}
    </div>
  )
}
