import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "../../../../lib/supabase/server";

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

export async function POST(request: NextRequest) {
  try {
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
    const bytes = new Uint8Array(await file.arrayBuffer());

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
    });

    if (rpcError) {
      await supabase.storage.from("manuscripts").remove([objectPath]).catch(() => {});
      return NextResponse.json({ error: rpcError.message }, { status: 400 });
    }

    return NextResponse.json({ fileId, objectPath, originalName: file.name, sizeBytes: file.size });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed." },
      { status: 500 }
    );
  }
}
