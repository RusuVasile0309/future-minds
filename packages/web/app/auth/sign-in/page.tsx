import Link from "next/link"
import type { Metadata } from "next"
import { AuthShell, GoogleGlyph } from "@/components/auth/auth-shell"
import { CredentialsForm, AuthDivider } from "@/components/auth/credentials-form"
import { Button } from "@/components/ui/button"
import { googleSignIn } from "@/app/auth/actions"

export const metadata: Metadata = {
  title: "Autentificare",
  robots: { index: false, follow: false },
}

export default function SignInPage({ searchParams }: { searchParams: { resetare?: string } }) {
  return (
    <AuthShell
      title="Bine ai revenit"
      subtitle="Autentifică-te ca să-ți continui aplicația."
      footer={
        <>
          Nu ai încă un cont?{" "}
          <Link href="/autentificare/inregistrare" className="font-medium text-primary hover:underline">
            Creează unul
          </Link>
        </>
      }
    >
      {searchParams.resetare === "ok" ? (
        <p
          role="status"
          className="mb-5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400"
        >
          Parola a fost schimbată. Autentifică-te cu parola nouă.
        </p>
      ) : null}

      <form action={googleSignIn}>
        <Button type="submit" variant="secondary" size="lg" className="w-full">
          <GoogleGlyph />
          Continuă cu Google
        </Button>
      </form>

      <AuthDivider />

      <CredentialsForm />
    </AuthShell>
  )
}
