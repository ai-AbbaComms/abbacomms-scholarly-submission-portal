import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "../../../../lib/supabase/service";

export async function GET(request: NextRequest) {
  const reference = (request.nextUrl.searchParams.get("reference") || request.nextUrl.searchParams.get("trxref") || "").trim();
  const secretKey = process.env.PAYSTACK_SECRET_KEY;

  if (!reference || !secretKey || !/^[A-Za-z0-9_-]{6,80}$/.test(reference)) {
    return NextResponse.redirect(new URL("/workspace/author?payment=invalid", request.url));
  }

  try {
    const verifyRes = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${secretKey}` },
      cache: "no-store",
    });

    const payload = (await verifyRes.json()) as {
      status?: boolean;
      data?: {
        status?: string;
        amount?: number;
        currency?: string;
        channel?: string;
        paid_at?: string;
        metadata?: { submission_id?: string };
      };
    };

    if (!verifyRes.ok || !payload.status || payload.data?.status !== "success") {
      const subId = payload.data?.metadata?.submission_id;
      const fallback = subId ? `/workspace/author/submissions/${subId}?payment=failed` : "/workspace/author?payment=failed";
      return NextResponse.redirect(new URL(fallback, request.url));
    }

    const supabase = createServiceClient();
    const { data: confirmed } = await supabase.rpc("confirm_submission_payment", {
      p_reference: reference,
      p_amount_kobo: payload.data.amount || 0,
      p_currency: payload.data.currency || "NGN",
      p_channel: payload.data.channel || "paystack",
      p_paid_at: payload.data.paid_at || new Date().toISOString(),
    });

    const submissionId = (confirmed as { submission_id?: string } | null)?.submission_id || payload.data.metadata?.submission_id;
    const dest = submissionId
      ? `/workspace/author/submissions/${submissionId}?payment=success`
      : "/workspace/author?payment=success";

    return NextResponse.redirect(new URL(dest, request.url));
  } catch {
    return NextResponse.redirect(new URL("/workspace/author?payment=error", request.url));
  }
}
