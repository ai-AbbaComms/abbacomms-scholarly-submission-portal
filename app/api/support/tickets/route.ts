import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "../../../../lib/supabase/server";
import { checkRateLimit, getClientIp } from "../../../../lib/rate-limit";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ tickets: [], user: null });
    }

    const [{ data: profile }, { data: tickets }] = await Promise.all([
      supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
      supabase
        .from("support_tickets")
        .select("id, reference, category, subject, status, admin_response, created_at, updated_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(15),
    ]);

    return NextResponse.json({
      tickets: tickets || [],
      user: {
        email: user.email || "",
        name: profile?.display_name || user.email?.split("@")[0] || "",
      },
    });
  } catch {
    return NextResponse.json({ tickets: [], user: null });
  }
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const limit = checkRateLimit(`support-ticket:${ip}`, 6, 10 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many support tickets submitted recently. Please wait a few minutes." },
        { status: 429 }
      );
    }

    const body = (await request.json()) as {
      name?: string;
      email?: string;
      category?: string;
      subject?: string;
      message?: string;
      pageUrl?: string;
      chatContext?: { role: string; text: string }[];
    };

    const supabase = await createClient();
    const { data, error } = await supabase.rpc("create_support_ticket", {
      p_name: String(body.name || "").trim(),
      p_email: String(body.email || "").trim(),
      p_category: String(body.category || "General Inquiry"),
      p_subject: String(body.subject || "").trim(),
      p_message: String(body.message || "").trim(),
      p_page_url: body.pageUrl ? String(body.pageUrl).slice(0, 300) : null,
      p_chat_context: Array.isArray(body.chatContext) ? body.chatContext.slice(-10) : [],
    });

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "Could not submit support ticket." },
        { status: 400 }
      );
    }

    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not submit support ticket." },
      { status: 500 }
    );
  }
}
