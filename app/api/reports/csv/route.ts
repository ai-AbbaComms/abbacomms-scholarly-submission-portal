import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "../../../../lib/supabase/server";
import { checkRateLimit, getClientIp } from "../../../../lib/rate-limit";
import { isTestSubmission } from "../../../../lib/portal-types";

function csvCell(value: unknown): string {
  let str = String(value ?? "");
  // Neutralize CSV formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replaceAll('"', '""')}"`;
}

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const limit = checkRateLimit(`csv-export:${ip}`, 12, 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many report exports. Please wait a minute." }, { status: 429 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { data: staffRoles } = await supabase
    .from("programme_roles")
    .select("programme_code, role")
    .eq("user_id", user.id)
    .in("role", ["admin", "committee", "chair", "editor", "production"]);

  if (!staffRoles?.length) {
    return NextResponse.json({ error: "Authorised staff role required." }, { status: 403 });
  }

  const programme = request.nextUrl.searchParams.get("programme");
  const stage = request.nextUrl.searchParams.get("stage");

  let query = supabase
    .from("submissions")
    .select("reference, programme_code, edition, category, title, stage, current_round, chair_recommendation, final_decision, submitted_at, updated_at")
    .order("submitted_at", { ascending: false });

  if (programme === "AICIC" || programme === "AJIC") {
    query = query.eq("programme_code", programme);
  }
  if (stage && stage !== "All") {
    query = query.eq("stage", stage);
  }

  const { data: rows, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const header = [
    "Reference",
    "Programme",
    "Edition",
    "Category",
    "Title",
    "Stage",
    "Round",
    "Chair Recommendation",
    "Final Decision",
    "Submitted At (UTC)",
    "Updated At (UTC)",
  ];
  const includeTest = request.nextUrl.searchParams.get("include_test") === "true";
  const filteredRows = includeTest
    ? (rows || [])
    : (rows || []).filter((r) => !isTestSubmission(r.reference, r.title));

  const lines = [
    header.map(csvCell).join(","),
    filteredRows.map((row) =>
      [
        row.reference,
        row.programme_code,
        row.edition,
        row.category,
        row.title,
        row.stage,
        row.current_round,
        row.chair_recommendation || "",
        row.final_decision || "",
        row.submitted_at,
        row.updated_at,
      ]
        .map(csvCell)
        .join(",")
    ),
  ];

  return new NextResponse(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="abbacomms-submissions-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
