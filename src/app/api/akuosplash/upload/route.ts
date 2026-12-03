import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { akuoGetCurrentUser } from "@/lib/akuosplash-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/akuosplash/upload
// Recibe una imagen (FormData: file) + tipo opcional, la comprime con sharp y
// devuelve un data URL (data:image/jpeg;base64,...). Sin storage externo (S3/cloudinary):
// la URL devuelta se guarda en la DB y se renderiza directo en <img src>.
// Compression: max 1280px, JPEG q82 → ~50-150KB por foto.
export async function POST(req: NextRequest) {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const formData = await req.formData();
  const file = formData.get("file");
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: "Falta el archivo" }, { status: 400 });
  }
  if (file.size > 15 * 1024 * 1024) {
    return NextResponse.json({ error: "El archivo supera 15MB" }, { status: 400 });
  }

  try {
    const buf = Buffer.from(await file.arrayBuffer());
    const out = await sharp(buf)
      .rotate() // respeta orientación EXIF (fotos de móvil)
      .resize(1280, 1280, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();
    const dataUrl = `data:image/jpeg;base64,${out.toString("base64")}`;
    return NextResponse.json({ url: dataUrl, uploadedToServer: true });
  } catch (e) {
    console.error("[upload] sharp error:", e);
    return NextResponse.json({ error: "No se pudo procesar la imagen" }, { status: 500 });
  }
}
