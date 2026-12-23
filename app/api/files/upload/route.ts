import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "../../../../lib/supabase/server";
import { checkRateLimit, getClientIp } from "../../../../lib/rate-limit";

const ALLOWED_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const ALLOWED_EXT = /\.(pdf|doc|docx)$/i;
const MAX_BYTES = 25 * 1024 * 1024; // 25 MB

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_").slice(0, 140);
}

function hasValidMagicBytes(bytes: Uint8Array, ext: string): boolean {
  if (bytes.length < 4) return false;
  const lower = ext.toLowerCase();
  // PDF: %PDF- (25 50 44 46)
  if (lower.endsWith(".pdf")) {
    return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  }
  // DOCX (ZIP): PK\x03\x04 (50 4B 03 04)
  if (lower.endsWith(".docx")) {
    return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  }
  // DOC (OLE2 Compound): D0 CF 11 E0
  if (lower.endsWith(".doc")) {
    return bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  }
  return false;
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const limit = checkRateLimit(`upload:${ip}`, 15, 60_000);
    if (!limit.allowed) {
      return NextResponse.json({ error: "Too many file uploads. Please wait a minute." }, { status: 429 });
    }

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const formData = await request.formData();
    const submissionId = String(formData.get("submissionId") || "").trim();
    const fileKind = String(formData.get("fileKind") || "manuscript").trim();
    const file = formData.get("file");

    if (!/^[0-9a-f-]{36}$/i.test(submissionId)) {
      return NextResponse.json({ error: "Invalid submission identifier." }, { status: 400 });
    }
    if (!["manuscript", "revision", "final", "supplementary"].includes(fileKind)) {
      return NextResponse.json({ error: "Invalid file kind." }, { status: 400 });
    }
    if (!(file instanceof File) || file.size <= 0) {
      return NextResponse.json({ error: "Please attach a valid manuscript file." }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: "File exceeds the 25 MB maximum limit." }, { status: 400 });
    }
    if (!ALLOWED_EXT.test(file.name)) {
      return NextResponse.json({ error: "Only PDF, DOC, and DOCX files are accepted." }, { status: 400 });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!hasValidMagicBytes(bytes, file.name)) {
      return NextResponse.json(
        { error: "File contents do not match a valid PDF, DOC, or DOCX document." },
        { status: 400 }
      );
    }

    const sha256Hash = crypto.createHash("sha256").update(bytes).digest("hex");

    const mediaType = ALLOWED_TYPES.has(file.type)
      ? file.type
      : file.name.toLowerCase().endsWith(".pdf")
        ? "application/pdf"
        : file.name.toLowerCase().endsWith(".doc")
          ? "application/msword"
          : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    const { data: sub, error: subError } = await supabase
      .from("submissions")
      .select("id, current_round")
      .eq("id", submissionId)
      .maybeSingle();

    if (subError || !sub) {
      return NextResponse.json({ error: "Submission not found or access denied." }, { status: 403 });
    }

    const safeName = sanitizeFilename(file.name);
    const objectPath = `${submissionId}/round-${sub.current_round}/${fileKind}/${crypto.randomUUID()}-${safeName}`;

    const { error: uploadError } = await supabase.storage
      .from("manuscripts")
      .upload(objectPath, bytes, { contentType: mediaType, upsert: false });

    if (uploadError) {
      return NextResponse.json({ error: `Storage upload failed: ${uploadError.message}` }, { status: 500 });
    }

    const { data: fileId, error: rpcError } = await supabase.rpc("register_submission_file", {
      p_submission_id: submissionId,
      p_file_kind: fileKind,
      p_object_path: objectPath,
      p_original_name: file.name,
      p_media_type: mediaType,
      p_size_bytes: file.size,
      p_sha256_hash: sha256Hash,
    });

    if (rpcError) {
      await supabase.storage.from("manuscripts").remove([objectPath]).catch(() => {});
      console.error("[ASP upload RPC error]", rpcError.message);
      return NextResponse.json(
        { error: "We could not attach your manuscript file. Please try again or contact the Support Desk." },
        { status: 400 }
      );
    }

    // Re-run originality check now that the file's SHA-256 fingerprint is registered
    await supabase.rpc("run_originality_check", { p_submission_id: submissionId }).then(() => {}, () => {});

    return NextResponse.json({
      fileId,
      objectPath,
      originalName: file.name,
      sizeBytes: file.size,
      sha256: sha256Hash,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed." },
      { status: 500 }
    );
  }
}
