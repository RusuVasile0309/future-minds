import { PDFDocument, PDFFont, PDFPage, rgb, degrees, type RGB } from "pdf-lib"
import fontkit from "@pdf-lib/fontkit"
import { ADMIN_EXTRA_FILE_KEY, ADMIN_EXTRA_FILE_LABEL, FORM_SCHEMA, effectiveValue, fieldForAnswers, isFieldVisible } from "@fm/shared"
import type { AnswerValue, ApplicationDetail, ApplicationFile, ApplicationStatus, FormField } from "@fm/shared"
import { NOTO_SANS_REGULAR, NOTO_SANS_BOLD } from "./fonts"

/**
 * Exportul unei aplicații ca un singur PDF: întâi toate răspunsurile, pe secțiuni,
 * apoi fiecare document încărcat ca anexă numerotată. Pozele se pun câte una pe
 * o pagină A4 (cu orientarea EXIF aplicată); paginile PDF-urilor se copiază
 * integral, la mărimea lor, extinse cu o bandă de antet „Anexa N". Un fișier care nu se poate include (corupt,
 * protejat cu parolă) devine o pagină care spune asta — exportul nu eșuează.
 *
 * Varianta „scurtă" are doar numele, domiciliul, facultatea, datele părinților,
 * situațiile speciale și scrisorile (singurele anexe), fără notele comisiei.
 */

export type PdfVariant = "full" | "short"

export interface AnnexInput {
  file: ApplicationFile
  /** Conținutul fișierului; `null` dacă nu s-a putut citi din storage. */
  bytes: Uint8Array | null
}

// ── Layout (puncte PDF; A4 = 595×842) ────────────────────────────────────────
const PAGE_W = 595.28
const PAGE_H = 841.89
const MARGIN = 48
const CONTENT_W = PAGE_W - 2 * MARGIN
const LABEL_W = 200
const VALUE_X = MARGIN + LABEL_W + 12
const VALUE_W = PAGE_W - MARGIN - VALUE_X
const BODY_SIZE = 9.5
const LINE_H = 13.5
const FOOTER_Y = 26
// Linia de bază a textului din subsol și banda adăugată sub paginile PDF copiate.
const FOOTER_TEXT_V = 14
const FOOTER_STRIP = 28
// Antetul paginilor de anexă (bandă sus) și zona rămasă pentru conținut.
const ANNEX_HEADER_H = 40
const ANNEX_PAD = 16

// Paleta de brand (aceeași ca în emailuri).
const INK = hex("#1E2F40")
const SLATE = hex("#44586D")
const MIST = hex("#D5DEE7")
const TINT = hex("#EEF2F6")
const AMBER = hex("#F2B544")
const WHITE = rgb(1, 1, 1)

const STATUS_LABEL: Record<ApplicationStatus, string> = {
  draft: "Ciornă",
  submitted: "Trimisă",
  under_review: "În evaluare",
  accepted: "Acceptată",
  rejected: "Respinsă",
  waitlist: "Listă de așteptare",
}

function hex(h: string): RGB {
  const n = parseInt(h.slice(1), 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

function formatDateTime(d: Date | string | null): string {
  if (!d) return "-"
  return new Date(d).toLocaleString("ro-RO", {
    timeZone: "Europe/Bucharest",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

// Valoarea unui câmp ca text. Datele calendaristice (YYYY-MM-DD) → ZZ.LL.AAAA.
function formatValue(field: FormField, raw: AnswerValue): string {
  const value = effectiveValue(field, raw)
  if (value === null || value === undefined || value === "") return "-"
  if (typeof value === "boolean") return value ? "Da" : "Nu"
  if (Array.isArray(value)) {
    if (value.length === 0) return "-"
    return value.map((v) => field.options?.find((o) => o.value === v)?.label ?? v).join(", ")
  }
  const opt = field.options?.find((o) => String(o.value) === String(value))
  if (opt) return opt.label
  if (field.type === "date" && typeof value === "string") {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
    if (m) return `${m[3]}.${m[2]}.${m[1]}`
  }
  return String(value)
}

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/**
 * Fontul inclus acoperă latin + diacriticele românești. Orice alt caracter (emoji,
 * alte alfabete) ar arunca la desenare, deci îl înlocuim cu „?".
 */
function makeSanitizer(font: PDFFont): (s: string) => string {
  const supported = new Set(font.getCharacterSet())
  return (s) => {
    let out = ""
    for (const ch of s.normalize("NFC").replace(/\t/g, " ").replace(/\r/g, "")) {
      const cp = ch.codePointAt(0)!
      out += ch === "\n" || supported.has(cp) ? ch : "?"
    }
    return out
  }
}

// Împarte textul pe rânduri care încap în `maxWidth` (respectă \n; rupe cuvintele prea lungi).
function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split("\n")) {
    let line = ""
    for (const word of paragraph.split(/ +/)) {
      const candidate = line ? `${line} ${word}` : word
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate
        continue
      }
      if (line) lines.push(line)
      // Cuvânt mai lat decât rândul (ex. un link): îl rupem pe caractere.
      let rest = word
      while (font.widthOfTextAtSize(rest, size) > maxWidth) {
        let i = rest.length - 1
        while (i > 1 && font.widthOfTextAtSize(rest.slice(0, i), size) > maxWidth) i--
        lines.push(rest.slice(0, i))
        rest = rest.slice(i)
      }
      line = rest
    }
    lines.push(line)
  }
  return lines
}

// ── Orientare ────────────────────────────────────────────────────────────────

/** Rotația (în grade, sens orar) cerută de tag-ul EXIF Orientation al unui JPEG. */
export function jpegRotation(bytes: Uint8Array): number {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return 0
  let pos = 2
  while (pos + 4 < bytes.length && bytes[pos] === 0xff) {
    const marker = bytes[pos + 1]
    const len = (bytes[pos + 2] << 8) | bytes[pos + 3]
    if (marker === 0xda) break // începutul datelor imaginii — nu mai urmează metadate
    // APP1 cu antet „Exif\0\0"
    if (marker === 0xe1 && bytes[pos + 4] === 0x45 && bytes[pos + 5] === 0x78 && bytes[pos + 6] === 0x69 && bytes[pos + 7] === 0x66) {
      const tiff = pos + 10
      const little = bytes[tiff] === 0x49
      const u16 = (o: number) => (little ? bytes[o] | (bytes[o + 1] << 8) : (bytes[o] << 8) | bytes[o + 1])
      const u32 = (o: number) =>
        little
          ? (bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] << 24)) >>> 0
          : ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0
      const ifd = tiff + u32(tiff + 4)
      if (ifd + 2 > bytes.length) return 0
      const count = u16(ifd)
      for (let i = 0; i < count; i++) {
        const entry = ifd + 2 + i * 12
        if (entry + 10 > bytes.length) return 0
        if (u16(entry) === 0x0112) {
          // Variantele în oglindă (2/4/5/7) sunt rare la telefoane; le tratăm ca rotația lor.
          const o = u16(entry + 8)
          return o === 3 || o === 4 ? 180 : o === 6 || o === 5 ? 90 : o === 8 || o === 7 ? 270 : 0
        }
      }
      return 0
    }
    pos += 2 + len
  }
  return 0
}

/**
 * Desenează un obiect (imagine sau pagină încorporată) de `w×h` rotit cu `cw` grade
 * în sens orar, scalat să încapă în cutia dată și centrat în ea.
 */
function drawFitted(
  box: { x: number; y: number; w: number; h: number },
  w: number,
  h: number,
  cw: number,
  draw: (opts: { x: number; y: number; width: number; height: number; rotate: ReturnType<typeof degrees> }) => void
) {
  const quarter = cw === 90 || cw === 270
  const shownW = quarter ? h : w
  const shownH = quarter ? w : h
  const scale = Math.min(box.w / shownW, box.h / shownH, 1)
  const sw = w * scale
  const sh = h * scale
  // Colțul stânga-jos al zonei afișate, centrată în cutie.
  const bx = box.x + (box.w - shownW * scale) / 2
  const by = box.y + (box.h - shownH * scale) / 2
  // pdf-lib rotește în sens trigonometric în jurul punctului (x, y).
  const ccw = (360 - cw) % 360
  const origin =
    ccw === 90 ? { x: bx + sh, y: by } : ccw === 180 ? { x: bx + sw, y: by + sh } : ccw === 270 ? { x: bx, y: by + sw } : { x: bx, y: by }
  draw({ ...origin, width: sw, height: sh, rotate: degrees(ccw) })
}

// ── Conținut ─────────────────────────────────────────────────────────────────

interface Block {
  title: string
  fields: FormField[]
}

function sectionFields(id: string): FormField[] {
  return FORM_SCHEMA.find((s) => s.id === id)?.fields ?? []
}

// Blocurile de date din PDF: în varianta completă, toate secțiunile formularului.
function blocksFor(variant: PdfVariant): Block[] {
  if (variant === "full") return FORM_SCHEMA.map((s) => ({ title: s.title, fields: s.fields }))
  const personal = sectionFields("personal")
  const pick = (keys: string[]) => personal.filter((f) => keys.includes(f.key))
  return [
    { title: "Date personale", fields: pick(["last_name", "first_name"]) },
    { title: "Domiciliu", fields: [...pick(["city"]), ...sectionFields("address")] },
    { title: "Facultate", fields: sectionFields("faculty") },
    { title: "Date despre părinți", fields: sectionFields("finance").filter((f) => /^(mother|father)_/.test(f.key)) },
    { title: "Situații speciale", fields: sectionFields("special") },
    { title: "Scrisori", fields: sectionFields("letters") },
  ]
}

/** Câmpurile de tip fișier care intră ca anexe în varianta dată (`null` = toate). */
export function annexFieldKeys(variant: PdfVariant): Set<string> | null {
  if (variant === "full") return null
  return new Set(blocksFor(variant).flatMap((b) => b.fields.filter((f) => f.type === "file").map((f) => f.key)))
}

// ── Generare ─────────────────────────────────────────────────────────────────

export async function buildApplicationPdf(
  detail: ApplicationDetail,
  fullName: string,
  annexes: AnnexInput[],
  variant: PdfVariant = "full"
): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const regular = await doc.embedFont(Buffer.from(NOTO_SANS_REGULAR, "base64"), { subset: true })
  const bold = await doc.embedFont(Buffer.from(NOTO_SANS_BOLD, "base64"), { subset: true })
  const clean = makeSanitizer(regular)

  const short = variant === "short"
  doc.setTitle(clean(`Cerere bursă FutureMinds${short ? " (sumar)" : ""} — ${fullName}`))
  doc.setSubject(detail.id)
  doc.setProducer("FutureMinds")
  doc.setCreationDate(new Date())

  const answers = detail.answers
  const ordered = orderAnnexes(annexes)
  const annexNo = new Map(ordered.map((a, i) => [a.file.id, i + 1]))

  // ── Partea 1: datele aplicației ───────────────────────────────────────────
  let page!: PDFPage
  let y = 0
  const newPage = () => {
    page = doc.addPage([PAGE_W, PAGE_H])
    y = PAGE_H - MARGIN
  }
  const ensure = (needed: number) => {
    if (y - needed < MARGIN + 10) newPage()
  }

  newPage()
  // Antet: bandă navy cu titlul și id-ul aplicației.
  page.drawRectangle({ x: 0, y: PAGE_H - 92, width: PAGE_W, height: 92, color: INK })
  page.drawRectangle({ x: 0, y: PAGE_H - 95, width: PAGE_W, height: 3, color: AMBER })
  page.drawText(short ? "FutureMinds · Cerere de bursă (sumar)" : "FutureMinds · Cerere de bursă", { x: MARGIN, y: PAGE_H - 40, size: 17, font: bold, color: WHITE })
  page.drawText(clean(`ID aplicație: ${detail.id}`), { x: MARGIN, y: PAGE_H - 64, size: 9.5, font: regular, color: MIST })
  y = PAGE_H - 95 - 30

  page.drawText(clean(fullName), { x: MARGIN, y, size: 15, font: bold, color: INK })
  y -= 22

  const meta: [string, string][] = [
    ["Status", STATUS_LABEL[detail.status] ?? detail.status],
    ["Cohortă", detail.cohort],
    ["Trimisă la", formatDateTime(detail.submittedAt)],
    ["Email cont", detail.applicant.email ?? "-"],
    ["Exportat la", formatDateTime(new Date())],
    ["Anexe", ordered.length ? `${ordered.length} document(e), la finalul acestui PDF` : "niciuna"],
  ]
  for (const [label, value] of meta) {
    page.drawText(clean(label), { x: MARGIN, y, size: BODY_SIZE, font: regular, color: SLATE })
    page.drawText(clean(value), { x: MARGIN + 90, y, size: BODY_SIZE, font: bold, color: INK })
    y -= LINE_H
  }
  y -= 10

  const drawRow = (label: string, value: string) => {
    const labelLines = wrap(clean(label), regular, BODY_SIZE, LABEL_W)
    const valueLines = wrap(clean(value), bold, BODY_SIZE, VALUE_W)
    const rowLines = Math.max(labelLines.length, valueLines.length)
    // Rândurile foarte lungi (texte libere) se pot întinde pe mai multe pagini.
    let printed = 0
    while (printed < rowLines) {
      ensure(LINE_H + 6)
      const fit = Math.max(1, Math.floor((y - MARGIN - 10) / LINE_H))
      const chunk = Math.min(fit, rowLines - printed)
      for (let i = 0; i < chunk; i++) {
        const li = labelLines[printed + i]
        const vi = valueLines[printed + i]
        if (li) page.drawText(li, { x: MARGIN, y: y - BODY_SIZE, size: BODY_SIZE, font: regular, color: SLATE })
        if (vi) page.drawText(vi, { x: VALUE_X, y: y - BODY_SIZE, size: BODY_SIZE, font: bold, color: INK })
        y -= LINE_H
      }
      printed += chunk
    }
    y -= 4
    page.drawLine({ start: { x: MARGIN, y: y + 1 }, end: { x: PAGE_W - MARGIN, y: y + 1 }, thickness: 0.5, color: MIST })
    y -= 5
  }

  const drawSectionTitle = (title: string) => {
    ensure(60) // titlul nu rămâne singur la capăt de pagină
    y -= 8
    page.drawRectangle({ x: MARGIN, y: y - 20, width: CONTENT_W, height: 22, color: TINT })
    page.drawRectangle({ x: MARGIN, y: y - 20, width: 3, height: 22, color: AMBER })
    page.drawText(clean(title), { x: MARGIN + 10, y: y - 14, size: 11, font: bold, color: INK })
    y -= 30
  }

  for (const block of blocksFor(variant)) {
    const fields = block.fields
      .filter((f) => !f.derived && isFieldVisible(f, answers))
      .map((f) => fieldForAnswers(f, answers))
    if (fields.length === 0) continue
    drawSectionTitle(block.title)
    for (const field of fields) {
      if (field.type === "file") {
        const files = detail.files.filter((f) => f.fieldKey === field.key)
        const value = files.length
          ? files.map((f) => `${f.fileName} (${formatSize(f.sizeBytes)}) — Anexa ${annexNo.get(f.id)}`).join("\n")
          : "-"
        drawRow(field.label, value)
      } else {
        drawRow(field.label, formatValue(field, answers[field.key] ?? null))
      }
    }
  }

  // Notele evaluatorului (date interne, nu ale candidatului) — doar dacă există.
  const scores: [string, number | null][] = [
    ["Notă scrisoare de intenție (1–3)", detail.coverLetterScore],
    ["Notă scrisoare de recomandare (1–3)", detail.recommendationLetterScore],
    ["Implicare · job (0–1)", detail.implicareJobScore],
    ["Implicare · proiecte (0–1)", detail.implicareProiecteScore],
    ["Implicare · voluntariat (0–1)", detail.implicareVoluntariatScore],
  ]
  if (!short && scores.some(([, v]) => v != null)) {
    drawSectionTitle("Evaluare (completată de comisie)")
    for (const [label, v] of scores) drawRow(label, v == null ? "-" : String(v))
  }

  // ── Partea 2: anexele ─────────────────────────────────────────────────────
  for (const [i, annex] of ordered.entries()) {
    const field = FORM_SCHEMA.flatMap((s) => s.fields).find((f) => f.key === annex.file.fieldKey)
    const label =
      field?.label ?? (annex.file.fieldKey === ADMIN_EXTRA_FILE_KEY ? ADMIN_EXTRA_FILE_LABEL : annex.file.fieldKey)
    const title = `Anexa ${i + 1} · ${label}`
    await appendAnnex(doc, annex, title, { regular, bold, clean })
  }

  // Subsol pe toate paginile: id + numerotare. Paginile copiate din PDF-urile
  // anexate au propria mărime/rotație, deci desenăm în coordonatele afișate.
  const pages = doc.getPages()
  pages.forEach((p, i) => {
    const frame = displayFrame(p)
    const k = frame.width / PAGE_W
    const text = clean(`${detail.id} · pagina ${i + 1} din ${pages.length}`)
    const w = regular.widthOfTextAtSize(text, 7.5) * k
    p.drawText(text, { ...frame.at((frame.width - w) / 2, FOOTER_TEXT_V * k), size: 7.5 * k, font: regular, color: SLATE })
  })

  return doc.save()
}

// Anexele urmează ordinea câmpurilor din formular, apoi ordinea încărcării.
function orderAnnexes(annexes: AnnexInput[]): AnnexInput[] {
  const order = new Map(FORM_SCHEMA.flatMap((s) => s.fields).map((f, i) => [f.key, i]))
  return [...annexes].sort((a, b) => {
    const fa = order.get(a.file.fieldKey) ?? Number.MAX_SAFE_INTEGER
    const fb = order.get(b.file.fieldKey) ?? Number.MAX_SAFE_INTEGER
    return fa - fb || new Date(a.file.uploadedAt).getTime() - new Date(b.file.uploadedAt).getTime()
  })
}

type Fonts = { regular: PDFFont; bold: PDFFont; clean: (s: string) => string }

/**
 * Sistemul de coordonate al paginii așa cum o vede cititorul: lățime/înălțime
 * după rotația /Rotate, cu originea în colțul stânga-jos afișat. `at(u, v)` dă
 * poziția + rotația cu care un text/dreptunghi desenat în pagină apare drept.
 */
function displayFrame(page: PDFPage) {
  const r = ((page.getRotation().angle % 360) + 360) % 360
  const { x: X, y: Y, width: W, height: H } = page.getCropBox()
  const quarter = r === 90 || r === 270
  const toPage = (u: number, v: number) =>
    r === 90
      ? { x: X + W - v, y: Y + u }
      : r === 180
        ? { x: X + W - u, y: Y + H - v }
        : r === 270
          ? { x: X + v, y: Y + H - u }
          : { x: X + u, y: Y + v }
  return {
    width: quarter ? H : W,
    height: quarter ? W : H,
    at: (u: number, v: number) => ({ ...toPage(u, v), rotate: degrees(r) }),
  }
}

/**
 * Mărește pagina cu o bandă sus (antet) și una jos (subsol), în sensul afișat,
 * fără să atingă conținutul original — nimic din document nu e acoperit.
 */
function extendPage(page: PDFPage, top: number, bottom: number) {
  const r = ((page.getRotation().angle % 360) + 360) % 360
  const { x, y, width: w, height: h } = page.getCropBox()
  const box =
    r === 90
      ? { x: x - top, y, w: w + top + bottom, h }
      : r === 180
        ? { x, y: y - top, w, h: h + top + bottom }
        : r === 270
          ? { x: x - bottom, y, w: w + top + bottom, h }
          : { x, y: y - bottom, w, h: h + top + bottom }
  page.setMediaBox(box.x, box.y, box.w, box.h)
  page.setCropBox(box.x, box.y, box.w, box.h)
}

// Banda „Anexa N" din capul paginii, scalată după lățimea afișată a paginii.
function drawAnnexHeader(page: PDFPage, title: string, subtitle: string, fonts: Fonts) {
  const f = displayFrame(page)
  const k = f.width / PAGE_W
  const top = f.height
  page.drawRectangle({ ...f.at(0, top - ANNEX_HEADER_H * k), width: f.width, height: ANNEX_HEADER_H * k, color: INK })
  page.drawRectangle({ ...f.at(0, top - (ANNEX_HEADER_H + 2) * k), width: f.width, height: 2 * k, color: AMBER })
  const t = wrap(fonts.clean(title), fonts.bold, 10, CONTENT_W)[0]
  const s = wrap(fonts.clean(subtitle), fonts.regular, 8, CONTENT_W)[0]
  page.drawText(t, { ...f.at(MARGIN * k, top - 18 * k), size: 10 * k, font: fonts.bold, color: WHITE })
  page.drawText(s, { ...f.at(MARGIN * k, top - 31 * k), size: 8 * k, font: fonts.regular, color: MIST })
}

function annexPage(doc: PDFDocument, title: string, subtitle: string, fonts: Fonts): PDFPage {
  const page = doc.addPage([PAGE_W, PAGE_H])
  drawAnnexHeader(page, title, subtitle, fonts)
  return page
}

// Zona în care se încadrează conținutul unei pagini de anexă (sub antet, deasupra subsolului).
const ANNEX_BOX = {
  x: MARGIN / 2,
  y: FOOTER_Y + 4,
  w: PAGE_W - MARGIN,
  h: PAGE_H - ANNEX_HEADER_H - 2 - ANNEX_PAD - (FOOTER_Y + 4),
}

async function appendAnnex(doc: PDFDocument, annex: AnnexInput, title: string, fonts: Fonts) {
  const { file, bytes } = annex
  const fail = (reason: string) => {
    const page = annexPage(doc, title, file.fileName, fonts)
    const lines = wrap(fonts.clean(reason), fonts.regular, 11, CONTENT_W)
    lines.forEach((l, i) =>
      page.drawText(l, { x: MARGIN, y: PAGE_H - ANNEX_HEADER_H - 50 - i * 16, size: 11, font: fonts.regular, color: SLATE })
    )
  }

  if (!bytes) return fail("Fișierul nu a putut fi descărcat din stocare. Deschide-l din portalul de administrare.")

  try {
    if (file.contentType === "image/jpeg" || file.contentType === "image/png") {
      const image = file.contentType === "image/png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
      const rotation = file.contentType === "image/jpeg" ? jpegRotation(bytes) : 0
      const page = annexPage(doc, title, file.fileName, fonts)
      drawFitted(ANNEX_BOX, image.width, image.height, rotation, (o) => page.drawImage(image, o))
      return
    }

    if (file.contentType === "application/pdf") {
      const src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
      if (src.isEncrypted) {
        return fail("PDF-ul este protejat cu parolă, deci nu poate fi inclus. Deschide-l din portalul de administrare.")
      }
      // Formularele completate se „coc" în pagină, ca valorile să rămână vizibile.
      try {
        src.getForm().flatten({ updateFieldAppearances: false })
      } catch {
        // formular atipic — paginile se copiază oricum, cu adnotările lor
      }
      // Paginile se copiază integral (conținut, adnotări, semnături, rotație), la
      // mărimea lor; doar se extind cu banda de antet și cea de subsol.
      const copied = await doc.copyPages(src, src.getPageIndices())
      if (copied.length === 0) return fail("PDF-ul nu are nicio pagină.")
      copied.forEach((page, i) => {
        doc.addPage(page)
        const k = displayFrame(page).width / PAGE_W
        extendPage(page, (ANNEX_HEADER_H + 2) * k, FOOTER_STRIP * k)
        drawAnnexHeader(page, title, `${file.fileName} · pagina ${i + 1} din ${copied.length}`, fonts)
      })
      return
    }

    fail(`Tipul de fișier (${file.contentType}) nu poate fi inclus în PDF.`)
  } catch {
    fail("Fișierul pare corupt sau într-un format neacceptat, deci nu a putut fi inclus. Deschide-l din portalul de administrare.")
  }
}
