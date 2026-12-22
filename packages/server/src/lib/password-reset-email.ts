import { BRAND, FONT_BODY, FONT_DISPLAY, appBaseUrl, getConfig, getTransporter } from "./email"

// Emailul cu linkul de resetare a parolei — același template de brand ca restul.

function renderHtml(link: string): string {
  const base = appBaseUrl()
  return `<!doctype html>
<html lang="ro">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
</head>
<body style="margin:0;padding:0;background:${BRAND.tint};font-family:${FONT_BODY};color:${BRAND.ink};-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.tint};">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="640" cellpadding="0" cellspacing="0" style="width:640px;max-width:100%;background:${BRAND.white};border:1px solid ${BRAND.mist};border-radius:16px;overflow:hidden;">
        <tr><td style="background:${BRAND.ink};padding:26px 32px;" align="center">
          <img src="${base}/futureminds-logo-alb.png" alt="FutureMinds" height="28" style="height:28px;width:auto;display:block;border:0;">
        </td></tr>
        <tr><td style="height:4px;background:${BRAND.amber};font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:32px 32px 4px 32px;">
          <h1 style="margin:0 0 14px 0;font-family:${FONT_DISPLAY};font-size:22px;font-weight:600;color:${BRAND.ink};">Resetează-ți parola</h1>
          <p style="margin:0 0 14px 0;color:${BRAND.ink};font-size:15px;line-height:1.6;">
            Am primit o cerere de resetare a parolei pentru contul tău FutureMinds. Apasă butonul de mai jos ca să alegi o parolă nouă. Linkul e valabil o oră și poate fi folosit o singură dată.
          </p>
        </td></tr>
        <tr><td style="padding:8px 32px 0 32px;">
          <a href="${link}" style="display:inline-block;background:${BRAND.ink};color:${BRAND.white};font-family:${FONT_DISPLAY};font-size:14px;font-weight:600;text-decoration:none;padding:12px 22px;border-radius:10px;">Setează parola nouă</a>
        </td></tr>
        <tr><td style="padding:18px 32px 0 32px;">
          <p style="margin:0;color:${BRAND.slate};font-size:13px;line-height:1.6;">
            Dacă butonul nu merge, copiază linkul în browser:<br>
            <a href="${link}" style="color:${BRAND.primary};word-break:break-all;">${link}</a>
          </p>
        </td></tr>
        <tr><td style="padding:30px 32px 34px 32px;">
          <div style="border-top:1px solid ${BRAND.mist};padding-top:18px;">
            <p style="margin:0 0 6px 0;color:${BRAND.slate};font-size:12px;line-height:1.6;">
              Dacă nu tu ai cerut resetarea, ignoră acest email — parola rămâne neschimbată.
            </p>
            <p style="margin:0;color:${BRAND.primary};font-size:12px;font-weight:600;">
              FutureMinds · <a href="${base}" style="color:${BRAND.primary};text-decoration:none;">burse-future-minds.ro</a>
            </p>
          </div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
}

function renderText(link: string): string {
  return `Resetează-ți parola FutureMinds

Am primit o cerere de resetare a parolei pentru contul tău. Deschide linkul de mai jos ca să alegi o parolă nouă (valabil o oră, o singură folosire):

${link}

Dacă nu tu ai cerut resetarea, ignoră acest email — parola rămâne neschimbată.`
}

/** Link absolut către pagina de resetare pentru un token. */
export function passwordResetLink(token: string): string {
  return `${appBaseUrl()}/autentificare/resetare-parola?token=${encodeURIComponent(token)}`
}

/** Trimite emailul de resetare. Aruncă dacă SMTP nu e configurat sau trimiterea eșuează. */
export async function sendPasswordResetEmail(to: string, token: string): Promise<void> {
  const cfg = getConfig()
  if (!cfg) throw new Error("SMTP neconfigurat (SMTP_HOST / SMTP_USER / SMTP_PASS / EMAIL_FROM)")
  const link = passwordResetLink(token)
  const info = await getTransporter(cfg).sendMail({
    from: cfg.from,
    to,
    subject: "Resetarea parolei FutureMinds",
    html: renderHtml(link),
    text: renderText(link),
  })
  console.info(`[email] Resetare parolă trimisă → to=${to} messageId=${info.messageId}`)
}
