import { NextRequest, NextResponse } from "next/server"
import { ApplicationsService, FilesService, ALLOWED_DOC_TYPES, StorageError } from "@fm/server"
import { requireRole, CAN_MUTATE } from "@/lib/api-auth"
import { ADMIN_EXTRA_FILE_KEY, allFields } from "@fm/shared"
import type { ApiResponse } from "@fm/shared"

export const runtime = "nodejs"

const MAX_BYTES = 10 * 1024 * 1024 // 10 MB, ca la upload-ul elevului

// Câmpurile pe care comisia poate atașa documente: orice câmp de tip fișier din
// formular + zona de documente suplimentare.
const FILE_KEYS = new Set([...allFields().filter((f) => f.type === "file").map((f) => f.key), ADMIN_EXTRA_FILE_KEY])

// Adaugă un document la aplicația unui candidat (orice status) — doar SUPER_USER.
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
): Promise<NextResponse<ApiResponse>> {
  const guard = await requireRole(CAN_MUTATE)
  if (!guard.ok) return guard.response

  const form = await req.formData().catch(() => null)
  const file = form?.get("file")
  const fieldKey = (form?.get("fieldKey") as string | null)?.trim()

  if (!(file instanceof File)) {
    return NextResponse.json({ success: false, error: "Niciun fișier trimis.", code: 400 }, { status: 400 })
  }
  if (!fieldKey || !FILE_KEYS.has(fieldKey)) {
    return NextResponse.json({ success: false, error: "Câmp țintă invalid.", code: 400 }, { status: 400 })
  }
  if (!ALLOWED_DOC_TYPES.includes(file.type)) {
    return NextResponse.json(
      { success: false, error: "Încarcă un PDF sau o poză (JPG, PNG). Maxim 10 MB.", code: 400 },
      { status: 400 }
    )
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ success: false, error: "Fișierul e prea mare. Maxim 10 MB.", code: 400 }, { status: 400 })
  }

  const application = await ApplicationsService.getById(params.id)
  if (!application) {
    return NextResponse.json({ success: false, error: "Aplicația nu există", code: 404 }, { status: 404 })
  }

  try {
    const record = await FilesService.attach(application.id, fieldKey, {
      data: await file.arrayBuffer(),
      contentType: file.type,
      fileName: file.name,
      size: file.size,
    })
    console.info(`[admin] document adăugat appId=${params.id} field=${fieldKey} de userId=${guard.userId}`)
    return NextResponse.json({ success: true, data: record })
  } catch (e) {
    if (e instanceof StorageError) {
      return NextResponse.json({ success: false, error: e.message, code: e.code }, { status: e.code })
    }
    throw e
  }
}
