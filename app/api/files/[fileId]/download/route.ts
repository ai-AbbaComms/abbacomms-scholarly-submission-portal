import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "../../../../../lib/supabase/server";
import { checkRateLimit, getClientIp } from "../../../../../lib/rate-limit";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ fileId: string }> }
) {
  const ip = getClientIp(request);
  const limit = checkRateLimit(`download:${ip}`, 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many download requests. Please wait a minute." }, { status: 429 });
  }

  const { fileId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(fileId)) {
    return NextResponse.json({ error: "Invalid file ID." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { data: fileRow, error } = await supabase
    .from("submission_files")
    .select("object_path, original_name")
    .eq("id", fileId)
    .maybeSingle();

  if (error || !fileRow) {
    return NextResponse.json({ error: "File not found or access denied." }, { status: 404 });
  }

  const { data: signed, error: signError } = await supabase.storage
    .from("manuscripts")
    .createSignedUrl(fileRow.object_path, 60, { download: fileRow.original_name });

  if (signError || !signed?.signedUrl) {
    return NextResponse.json({ error: "Could not generate secure download link." }, { status: 500 });
  }

  return NextResponse.redirect(signed.signedUrl, {
    status: 302,
    headers: {
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
