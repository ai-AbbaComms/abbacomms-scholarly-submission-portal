import { NextResponse, type NextRequest } from "next/server";
import { checkRateLimit, getClientIp } from "../../../../lib/rate-limit";

type ChatMessage = { role: "user" | "assistant"; text: string };

const SYSTEM_PROMPT = `You are a senior Editorial Support Specialist at the AbbaComms Scholarly Support Desk.
Write naturally, warmly, and concisely — exactly like a helpful human university publishing coordinator.

CRITICAL FORMATTING RULES:
- NEVER use markdown asterisks (* or **), hashtags (#), or raw markdown syntax.
- Use clean plain text with short paragraphs and simple numbered lines (1., 2., 3.) or hyphens (-) when listing items.
- Never say "As an AI" or sound robotic. Speak directly as part of the AbbaComms Support Desk ("We accept...", "You can...").

Portal knowledge:
- Two independent programmes share this portal:
  1. AICIC 2027 Conference (14–15 August 2027, fully virtual; official site abbacomms.com/aicic2027):
     - Four official tracks: Innovation, Technology & Society; Strategic Communication & Policy; Digital Inclusion & Emerging Technologies; AI, Sustainability, Education & Global Development.
     - Approved schedule: Submission opens 16 January 2027; Submission deadline 31 March 2027; Decision notifications 30 April 2027; Final manuscript deadline 31 May 2027; Registration closes 30 June 2027; Conference 14–15 August 2027.
     - At least 2 independent reviewers assess each paper, the Track Chair records a recommendation, and the Scientific & Technical Committee makes the final decision.
  2. AJIC Journal (AbbaComms Journal of Innovation & Communication; official guidelines abbacomms.com/ajic/guidelines): Year-round rolling intake with April and October issues (Research article, Review paper, Case study, Policy brief) across 7 official focus areas: Strategic Communication; AI and Society; Digital Inclusion; Innovation for Development; Media and Storytelling; Policy, Governance and Impact; Emerging Technologies (with Education and Sustainability welcomed as cross-cutting themes). Double-anonymous peer review with authorised editorial decisions.
  3. Publication Ethics & Policies: All 10 policies (peer review, editorial independence, duplicate prevention, COI, Generative AI disclosure, appeals, charges & waivers, copyright) are published at /policies.
- AICIC conference acceptance never guarantees AJIC journal publication or indexing.
- Accepted manuscript formats: PDF, DOC, or DOCX up to 25 MB, verified for file integrity and stored privately with short-lived signed downloads.
- Payments: When a programme fee applies, authors can pay securely via Paystack directly from their submission page, or request an authorized waiver where eligible.
- Accounts & Passwords: One account covers both AICIC and AJIC. Passwords require at least 8 characters with uppercase, lowercase, a number, and a symbol. Users can reset passwords via "Forgot password?" on the Sign In page and update affiliation, country, and ORCID in "Profile & ORCID".
- Roles: New accounts receive Author and Reviewer access. Track Chair, Journal Editor, and Administrator roles are assigned by portal Administrators.
- Deadlines: Shown in West Africa Time (WAT, UTC+1), UTC, and local browser time.
- Escalation: If someone reports a technical bug, payment issue, role request, or needs manual review, politely invite them to switch to the "Submit Ticket" tab at the top of this window so an Administrator can handle their case directly.`;

function sanitizeResponse(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/^\s*\*\s+/gm, "- ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function builtInFallback(question: string): string {
  const q = question.toLowerCase();
  if (q.includes("submit") || q.includes("upload") || q.includes("paper") || q.includes("manuscript")) {
    return "To submit a manuscript:\n1. Sign in and open your Author workspace.\n2. Select New Submission in the left sidebar.\n3. Choose AICIC 2027 or AJIC, pick your track and category, enter your details, and upload your PDF, DOC, or DOCX file (up to 25 MB).\n4. Confirm the originality declaration to receive your official reference number immediately.\n\nIf you run into any difficulty, switch to the Submit Ticket tab above and our administrators will assist you directly.";
  }
  if (q.includes("pay") || q.includes("fee") || q.includes("paystack") || q.includes("waiver")) {
    return "When a submission or publication fee applies for your programme, you can pay securely via Paystack right from your submission page. Official payment receipts are recorded automatically. If you have a payment question or need a fee waiver review, please use the Submit Ticket tab above.";
  }
  if (q.includes("password") || q.includes("login") || q.includes("sign in") || q.includes("account")) {
    return "Passwords must be at least 8 characters and include uppercase, lowercase, a number, and a symbol. If you forgot your password, click Forgot password? on the Sign In page. For account recovery or role access requests, please switch to the Submit Ticket tab above.";
  }
  if (q.includes("review") || q.includes("coi") || q.includes("conflict")) {
    return "Both AICIC 2027 and AJIC follow independent double-anonymous peer review. Invited reviewers see only the title, abstract, and keywords to check for any conflict of interest before accepting and accessing the blinded manuscript.";
  }
  if (q.includes("file") || q.includes("format") || q.includes("size") || q.includes("pdf")) {
    return "We accept the following manuscript formats across the portal:\n- Formats: PDF, DOC, or DOCX\n- Maximum file size: 25 MB\n\nEvery uploaded file is verified and stored privately with short-lived signed download links.";
  }
  return "Hello! I can help you with AICIC 2027 and AJIC submissions, accepted file formats, peer review, Paystack payments, and account settings.\n\nIf you need direct assistance from a Portal Administrator, simply open the Submit Ticket tab at the top of this window.";
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const limit = checkRateLimit(`support-chat:${ip}`, 20, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { reply: "You have sent several messages in a short time. Please wait a moment or use the Submit Ticket tab above to reach our team." },
        { status: 429 }
      );
    }

    const body = (await request.json()) as { messages?: ChatMessage[]; pathname?: string };
    const messages = Array.isArray(body.messages) ? body.messages.slice(-10) : [];
    const lastUserMessage = [...messages].reverse().find((m) => m.role === "user")?.text?.trim() || "";

    if (!lastUserMessage) {
      return NextResponse.json({ error: "Please enter a message." }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ reply: builtInFallback(lastUserMessage), source: "fallback" });
    }

    const contents = messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.text.slice(0, 1500) }],
    }));

    const contextNote = body.pathname ? `\nCurrent page the user is viewing: ${body.pathname}` : "";

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT + contextNote }] },
          contents,
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 450,
          },
        }),
      }
    );

    if (!geminiRes.ok) {
      return NextResponse.json({ reply: builtInFallback(lastUserMessage), source: "fallback" });
    }

    const data = (await geminiRes.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const rawReply = data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim();
    const cleanReply = rawReply ? sanitizeResponse(rawReply) : "";

    return NextResponse.json({
      reply: cleanReply || builtInFallback(lastUserMessage),
      source: cleanReply ? "gemini" : "fallback",
    });
  } catch {
    return NextResponse.json({
      reply: "We are having trouble connecting right now. Please switch to the Submit Ticket tab above to contact our Portal Administrator directly.",
      source: "fallback",
    });
  }
}
