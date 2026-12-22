"use client"

import Link from "next/link"
import { useFormState, useFormStatus } from "react-dom"
import { MailCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { Label } from "@/components/ui/label"
import {
  requestPasswordReset,
  resetPassword,
  type ForgotPasswordState,
  type ResetPasswordState,
} from "@/app/auth/actions"

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" size="lg" className="w-full" disabled={pending}>
      {pending ? "Se procesează…" : label}
    </Button>
  )
}

function FormError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
      {message}
    </p>
  )
}

// Pasul 1: emailul contului → trimitem linkul de resetare.
export function ForgotPasswordForm() {
  const [state, formAction] = useFormState<ForgotPasswordState, FormData>(requestPasswordReset, {})

  if (state?.sent) {
    return (
      <div className="text-center">
        <MailCheck className="mx-auto size-10 text-primary" />
        <p className="mt-4 text-sm text-muted-foreground">
          Dacă există un cont cu acest email, ți-am trimis un link de resetare. Verifică și folderul Spam. Linkul e
          valabil o oră.
        </p>
        <Button asChild size="lg" variant="secondary" className="mt-6 w-full">
          <Link href="/autentificare/intra">Înapoi la autentificare</Link>
        </Button>
      </div>
    )
  }

  return (
    <form action={formAction} className="space-y-4">
      <FormError message={state?.error} />
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required placeholder="nume@exemplu.ro" />
      </div>
      <SubmitButton label="Trimite linkul de resetare" />
    </form>
  )
}

// Pasul 2: parola nouă, cu tokenul din link.
export function ResetPasswordForm({ token }: { token: string }) {
  const [state, formAction] = useFormState<ResetPasswordState, FormData>(resetPassword, {})

  return (
    <form action={formAction} className="space-y-4">
      <FormError message={state?.error} />
      <input type="hidden" name="token" value={token} />
      <div className="space-y-1.5">
        <Label htmlFor="password">Parola nouă</Label>
        <PasswordInput id="password" name="password" autoComplete="new-password" required placeholder="Minim 8 caractere" />
        <p className="text-xs text-muted-foreground">
          Cel puțin 8 caractere, o literă mare, una mică și o cifră sau un caracter special.
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirmPassword">Confirmă parola</Label>
        <PasswordInput
          id="confirmPassword"
          name="confirmPassword"
          autoComplete="new-password"
          required
          placeholder="Repetă parola"
        />
      </div>
      <SubmitButton label="Salvează parola nouă" />
    </form>
  )
}
