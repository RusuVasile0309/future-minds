import Link from "next/link"
import type { Metadata } from "next"
import { AuthShell } from "@/components/auth/auth-shell"
import { ForgotPasswordForm } from "@/components/auth/password-reset-forms"

export const metadata: Metadata = {
  title: "Ai uitat parola?",
  robots: { index: false, follow: false },
}

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Ai uitat parola?"
      subtitle="Introdu emailul contului și îți trimitem un link pentru o parolă nouă."
      footer={
        <>
          Ți-ai amintit parola?{" "}
          <Link href="/autentificare/intra" className="font-medium text-primary hover:underline">
            Autentifică-te
          </Link>
        </>
      }
    >
      <ForgotPasswordForm />
    </AuthShell>
  )
}
