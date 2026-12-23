import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "../../../../lib/supabase/service";

export async function POST(request: NextRequest) {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-paystack-signature") || "";
  const expected = crypto.createHmac("sha512", secretKey).update(rawBody).digest("hex");

  const sigBuf = Buffer.from(signature, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  try {
    const event = JSON.parse(rawBody) as {
      event?: string;
      data?: {
        reference?: string;
        amount?: number;
        currency?: string;
        channel?: string;
        paid_at?: string;
      };
    };

    if (event.event === "charge.success" && event.data?.reference) {
      const supabase = createServiceClient();
      await supabase.rpc("confirm_submission_payment", {
        p_reference: event.data.reference,
        p_amount_kobo: event.data.amount || 0,
        p_currency: event.data.currency || "NGN",
        p_channel: event.data.channel || "paystack",
        p_paid_at: event.data.paid_at || new Date().toISOString(),
      });
    }

    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json({ error: "Malformed webhook payload" }, { status: 400 });
  }
}
