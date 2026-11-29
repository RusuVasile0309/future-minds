import { BRAND, FONT_BODY, FONT_DISPLAY, appBaseUrl, escapeHtml, getConfig, getTransporter } from "./email"

// Emailuri trimise manual din panoul admin (reminder-e, anunțuri) către utilizatori.
// Corpul e text simplu scris de admin; îl escapăm și îl încadrăm în același
// template de brand ca emailul de confirmare.

/** Datele unui destinatar folosite la înlocuirea placeholder-elor. */
export interface RecipientVars {
  firstName: string
  lastName: string
  percent: number | null
  missingRequired: string[]
}

// Placeholder-e acceptate în subiect și corp (lista e și în bulk-email-dialog.tsx):
// {prenume} {nume} {procent} {campuri_lipsa} {link}
const MISSING_TOKEN = "\u0000MISSING\u0000"

function applyVars(template: string, v: RecipientVars, link: string, missingAs: string): string {
  return template
    .replaceAll("{prenume}", v.firstName || "candidat")
    .replaceAll("{nume}", v.lastName)
    .replaceAll("{procent}", v.percent === null ? "0%" : `${v.percent}%`)
    .replaceAll("{link}", link)
    .replaceAll("{campuri_lipsa}", missingAs)
}

function applyUrl(): string {
  return `${appBaseUrl()}/apply`
}

export function renderSubject(subject: string, v: RecipientVars): string {
  return applyVars(subject, v, applyUrl(), v.missingRequired.join(", ")).replace(/\s+/g, " ").trim()
}

export function renderBulkHtml(body: string, v: RecipientVars, includeCta: boolean): string {
  const base = appBaseUrl()
  const link = applyUrl()
  const missingHtml = v.missingRequired.length
    ? `<ul style="margin:8px 0;padding-left:20px;color:${BRAND.ink};">${v.missingRequired
        .map((m) => `<li style="margin:2px 0;">${escapeHtml(m)}</li>`)
        .join("")}</ul>`
    : `<em style="color:${BRAND.slate};">nimic obligatoriu</em>`

  // Escapăm textul adminului, apoi reintroducem lista de câmpuri lipsă ca HTML.
  const text = escapeHtml(applyVars(body, v, link, MISSING_TOKEN))
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      // Placeholder-ul singur pe paragraf: lista direct, nu <ul> în <p>.
      if (p === MISSING_TOKEN) return `<div style="margin:0 0 14px 0;font-size:15px;line-height:1.6;">${missingHtml}</div>`
      const html = p
        .replace(/\n/g, "<br>")
        .replace(/(https?:\/\/[^\s<]+)/g, `<a href="$1" style="color:${BRAND.primary};">$1</a>`)
        .replaceAll(MISSING_TOKEN, missingHtml)
      return `<p style="margin:0 0 14px 0;color:${BRAND.ink};font-size:15px;line-height:1.6;">${html}</p>`
    })
    .join("")

  const cta = includeCta
    ? `<tr><td style="padding:8px 32px 0 32px;">
          <a href="${link}" style="display:inline-block;background:${BRAND.ink};color:${BRAND.white};font-family:${FONT_DISPLAY};font-size:14px;font-weight:600;text-decoration:none;padding:12px 22px;border-radius:10px;">Continuă aplicația</a>
        </td></tr>`
    : ""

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
        <tr><td style="padding:32px 32px 4px 32px;">${paragraphs}</td></tr>
        ${cta}
        <tr><td style="padding:30px 32px 34px 32px;">
          <div style="border-top:1px solid ${BRAND.mist};padding-top:18px;">
            <p style="margin:0 0 6px 0;color:${BRAND.slate};font-size:12px;line-height:1.6;">
              Primești acest email pentru că ai un cont pe platforma de burse FutureMinds.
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

export function renderBulkText(body: string, v: RecipientVars, includeCta: boolean): string {
  const missing = v.missingRequired.length ? v.missingRequired.map((m) => `- ${m}`).join("\n") : "nimic obligatoriu"
  const text = applyVars(body, v, applyUrl(), missing)
  const cta = includeCta ? `\n\nContinuă aplicația: ${applyUrl()}` : ""
  return `${text}${cta}\n\n—\nPrimești acest email pentru că ai un cont pe platforma de burse FutureMinds.`
}

/** Aruncă dacă SMTP nu e configurat — la trimiterea manuală vrem eroare explicită, nu omitere. */
export async function sendBulkMessage(input: { to: string; subject: string; html: string; text: string }): Promise<void> {
  const cfg = getConfig()
  if (!cfg) throw new Error("SMTP neconfigurat (SMTP_HOST / SMTP_USER / SMTP_PASS / EMAIL_FROM)")
  await getTransporter(cfg).sendMail({ from: cfg.from, ...input })
}
