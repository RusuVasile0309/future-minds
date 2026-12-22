"use server"

import { z } from "zod"
import { AuthError } from "next-auth"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { signIn, signOut } from "@/auth"
import { AuthService, sendPasswordResetEmail } from "@fm/server"

const REDIRECT_TO = "/contul-meu"

// „Intră cu Google" și „Creează cont cu Google" fac același lucru: dacă nu există
// cont, adapterul îl creează automat la primul sign-in (vezi callback-ul din auth.ts).
export async function googleSignIn() {
  await signIn("google", { redirectTo: REDIRECT_TO })
}

export async function googleSignUp() {
  await signIn("google", { redirectTo: REDIRECT_TO })
}

export async function signOutAction() {
  await signOut({ redirectTo: "/" })
}

// ── Email + parolă ─────────────────────────────────────────────────────────────

export type AuthFormState = { error?: string }

const signInSchema = z.object({
  email: z.string().trim().toLowerCase().email("Introdu o adresă de email validă."),
  password: z.string().min(1, "Introdu parola."),
})

// Parola: minim 8 caractere, cel puțin o literă mare, una mică și o cifră sau
// un caracter special.
const passwordSchema = z
  .string()
  .min(8, "Parola trebuie să aibă cel puțin 8 caractere.")
  .max(200)
  .regex(/[a-z]/, "Parola trebuie să conțină cel puțin o literă mică.")
  .regex(/[A-Z]/, "Parola trebuie să conțină cel puțin o literă mare.")
  .regex(/[\d\W]/, "Parola trebuie să conțină cel puțin o cifră sau un caracter special.")

const emailStepSchema = z.object({
  email: z.string().trim().toLowerCase().email("Introdu o adresă de email validă."),
})

const signUpSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Introdu o adresă de email validă."),
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Confirmă parola."),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Parolele nu coincid.",
    path: ["confirmPassword"],
  })

// Pasul 1 al înregistrării: validează emailul și verifică să nu existe deja.
export type EmailStepState = { error?: string; email?: string }

export async function checkEmailStep(
  _prev: EmailStepState,
  formData: FormData
): Promise<EmailStepState> {
  const parsed = emailStepSchema.safeParse({ email: formData.get("email") })
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Email invalid." }
  }

  const existing = await AuthService.getUserByEmail(parsed.data.email)
  if (existing) {
    return { error: "Există deja un cont cu acest email. Autentifică-te." }
  }

  return { email: parsed.data.email }
}

export async function credentialsSignIn(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  })
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Date invalide." }
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirectTo: REDIRECT_TO,
    })
  } catch (error) {
    // `signIn` cu `redirectTo` aruncă un redirect pe succes — trebuie re-aruncat.
    if (error instanceof AuthError) {
      return { error: "Email sau parolă incorecte." }
    }
    throw error
  }
  return {}
}

export async function credentialsSignUp(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const parsed = signUpSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  })
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Date invalide." }
  }

  const user = await AuthService.registerWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  })
  if (!user) {
    return { error: "Există deja un cont cu acest email. Autentifică-te." }
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirectTo: REDIRECT_TO,
    })
  } catch (error) {
    if (error instanceof AuthError) {
      // Contul s-a creat, dar auto-login a eșuat — trimite la pagina de login.
      return { error: "Contul a fost creat. Autentifică-te cu emailul și parola." }
    }
    throw error
  }
  return {}
}

// ── Resetare parolă ────────────────────────────────────────────────────────────

export type ForgotPasswordState = { error?: string; sent?: boolean }

// Limite anti-abuz: câte cereri de resetare pe email / pe IP într-o fereastră.
const RESET_MAX_PER_EMAIL = 3
const RESET_MAX_PER_IP = 10
const RESET_WINDOW_MS = 60 * 60 * 1000 // 1 oră

function clientIp(): string {
  const h = headers()
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown"
}

// Pasul 1: trimite linkul de resetare. Răspunsul e același indiferent dacă
// emailul are cont sau nu, ca formularul să nu poată fi folosit la enumerarea conturilor.
export async function requestPasswordReset(
  _prev: ForgotPasswordState,
  formData: FormData
): Promise<ForgotPasswordState> {
  const parsed = emailStepSchema.safeParse({ email: formData.get("email") })
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Email invalid." }
  }
  const email = parsed.data.email

  const ipLimited = await AuthService.hitRateLimit(`reset-ip:${clientIp()}`, RESET_MAX_PER_IP, RESET_WINDOW_MS)
  const emailLimited = await AuthService.hitRateLimit(`reset:${email}`, RESET_MAX_PER_EMAIL, RESET_WINDOW_MS)
  if (ipLimited || emailLimited) {
    return { error: "Prea multe cereri. Încearcă din nou peste o oră." }
  }

  try {
    const token = await AuthService.createPasswordResetToken(email)
    if (token) await sendPasswordResetEmail(email, token)
  } catch (e) {
    console.error("[auth] Eroare la trimiterea emailului de resetare:", e)
    return { error: "Nu am putut trimite emailul. Încearcă din nou mai târziu." }
  }
  return { sent: true }
}

export type ResetPasswordState = { error?: string }

const resetSchema = z
  .object({
    token: z.string().min(1, "Linkul de resetare e invalid."),
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Confirmă parola."),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Parolele nu coincid.",
    path: ["confirmPassword"],
  })

// Pasul 2: setează parola nouă cu tokenul din link, apoi trimite la login.
export async function resetPassword(
  _prev: ResetPasswordState,
  formData: FormData
): Promise<ResetPasswordState> {
  const parsed = resetSchema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  })
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Date invalide." }
  }

  const ok = await AuthService.resetPasswordWithToken(parsed.data.token, parsed.data.password)
  if (!ok) {
    return { error: "Linkul de resetare a expirat sau a fost deja folosit. Cere unul nou." }
  }
  redirect("/autentificare/intra?resetare=ok")
}
