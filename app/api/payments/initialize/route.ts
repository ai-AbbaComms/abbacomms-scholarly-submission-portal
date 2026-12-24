import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "../../../../lib/supabase/server";
import { checkRateLimit, getClientIp } from "../../../../lib/rate-limit";

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const limit = checkRateLimit(`pay-init:${ip}`, 10, 60_000);
    if (!limit.allowed) {
      return NextResponse.json({ error: "Too many payment attempts. Please wait a minute." }, { status: 429 });
    }

    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!secretKey) {
      return NextResponse.json(
        { error: "Paystack is not configured yet. Please ask the Portal Administrator to add PAYSTACK_SECRET_KEY." },
        { status: 503 }
      );
    }

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || !user.email) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const body = (await request.json()) as { submissionId?: string };
    const submissionId = String(body.submissionId || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(submissionId)) {
      return NextResponse.json({ error: "Invalid submission ID." }, { status: 400 });
    }

    const reference = `ABBA-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;

    const { data: initData, error: rpcError } = await supabase.rpc("initialize_submission_payment", {
      p_submission_id: submissionId,
      p_reference: reference,
    });

    if (rpcError || !initData) {
      return NextResponse.json({ error: rpcError?.message || "Could not initialize payment." }, { status: 400 });
    }

    const record = initData as {
      amount_kobo: number;
      currency: string;
      programme_code: string;
      submission_reference: string;
    };

    if (!record.amount_kobo || record.amount_kobo <= 0) {
      return NextResponse.json({ error: "Cannot initialize payment: fee amount must be greater than zero." }, { status: 400 });
    }

    const callbackUrl = `${request.nextUrl.origin}/api/payments/verify`;

    const paystackRes = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: user.email,
        amount: record.amount_kobo,
        currency: record.currency,
        reference,
        callback_url: callbackUrl,
        metadata: {
          submission_id: submissionId,
          submission_reference: record.submission_reference,
          programme_code: record.programme_code,
        },
      }),
    });

    const paystackJson = (await paystackRes.json()) as {
      status?: boolean;
      message?: string;
      data?: { authorization_url?: string; reference?: string };
    };

    if (!paystackRes.ok || !paystackJson.status || !paystackJson.data?.authorization_url) {
      return NextResponse.json(
        { error: paystackJson.message || "Paystack could not start the transaction." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      authorizationUrl: paystackJson.data.authorization_url,
      reference,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Payment initialization failed." },
      { status: 500 }
    );
  }
}
