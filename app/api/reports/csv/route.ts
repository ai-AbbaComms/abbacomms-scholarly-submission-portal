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
    .select("programme_code, role, track_id, suspended_at")
    .eq("user_id", user.id)
    .in("role", ["admin", "committee", "chair", "editor", "production"]);

  const activeStaffRoles = ((staffRoles || []) as {
    programme_code: "AICIC" | "AJIC";
    role: string;
    track_id: string | null;
    suspended_at?: string | null;
  }[]).filter((r) => !r.suspended_at);

  if (!activeStaffRoles.length) {
    return NextResponse.json({ error: "Authorised staff role required." }, { status: 403 });
  }

  const programme = request.nextUrl.searchParams.get("programme");
  const stage = request.nextUrl.searchParams.get("stage");

  const hasAdminAicic = activeStaffRoles.some((r) => r.role === "admin" && r.programme_code === "AICIC");
  const hasAdminAjic = activeStaffRoles.some((r) => r.role === "admin" && r.programme_code === "AJIC");
  const hasBroadAicic =
    hasAdminAicic || activeStaffRoles.some((r) => (r.role === "committee" || r.role === "production") && r.programme_code === "AICIC");
  const hasBroadAjic =
    hasAdminAjic || activeStaffRoles.some((r) => (r.role === "editor" || r.role === "production") && r.programme_code === "AJIC");
  const chairTrackIds = Array.from(
    new Set(
      activeStaffRoles
        .filter((r) => r.role === "chair" && r.programme_code === "AICIC" && Boolean(r.track_id))
        .map((r) => r.track_id as string),
    ),
  );

  let query = supabase
    .from("submissions")
    .select("reference, programme_code, track_id, edition, category, title, stage, current_round, chair_recommendation, final_decision, submitted_at, updated_at")
    .order("submitted_at", { ascending: false });

  if (programme === "AICIC" || programme === "AJIC") {
    query = query.eq("programme_code", programme);
  } else if (hasBroadAicic && !hasBroadAjic) {
    query = query.eq("programme_code", "AICIC");
  } else if (hasBroadAjic && !hasBroadAicic && chairTrackIds.length === 0) {
    query = query.eq("programme_code", "AJIC");
  } else if (!hasBroadAicic && !hasBroadAjic) {
    // Chair-only user: strictly scoped to AICIC and assigned track_id(s)
    query = query.eq("programme_code", "AICIC");
    if (chairTrackIds.length === 0) {
      return new NextResponse(
        '"Reference","Programme","Edition","Category","Title","Stage","Round","Chair Recommendation","Final Decision","Submitted At (UTC)","Updated At (UTC)"',
        {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="abbacomms-submissions-${new Date().toISOString().slice(0, 10)}.csv"`,
            "Cache-Control": "no-store",
          },
        },
      );
    }
    query = query.in("track_id", chairTrackIds);
  }

  // If requesting AICIC specifically without broad AICIC access, enforce Track Chair's own tracks
  if (programme === "AICIC" && !hasBroadAicic) {
    if (chairTrackIds.length === 0) {
      return NextResponse.json({ error: "Access restricted to your assigned AICIC track." }, { status: 403 });
    }
    query = query.in("track_id", chairTrackIds);
  }
  if (programme === "AJIC" && !hasBroadAjic) {
    return NextResponse.json({ error: "Authorised AJIC role required." }, { status: 403 });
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
