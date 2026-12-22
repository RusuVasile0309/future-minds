import Link from "next/link"
import type { Metadata } from "next"
import { AuthService } from "@fm/server"
import { AuthShell } from "@/components/auth/auth-shell"
import { ResetPasswordForm } from "@/components/auth/password-reset-forms"
import { Button } from "@/components/ui/button"

export const metadata: Metadata = {
  title: "Setează parola nouă",
  robots: { index: false, follow: false },
}

export const dynamic = "force-dynamic"

export default async function ResetPasswordPage({ searchParams }: { searchParams: { token?: string } }) {
  const token = searchParams.token?.trim() ?? ""
  const valid = token ? await AuthService.isPasswordResetTokenValid(token) : false

  if (!valid) {
    return (
      <AuthShell title="Link invalid sau expirat">
        <p className="text-center text-sm text-muted-foreground">
          Linkul de resetare a expirat sau a fost deja folosit. Cere unul nou — e valabil o oră.
        </p>
        <Button asChild size="lg" className="mt-6 w-full">
          <Link href="/autentificare/parola-uitata">Cere un link nou</Link>
        </Button>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Setează parola nouă" subtitle="Alege o parolă nouă pentru contul tău.">
      <ResetPasswordForm token={token} />
    </AuthShell>
  )
}
