import { NextResponse, type NextRequest } from "next/server";
import { checkRateLimit, getClientIp } from "../../../../lib/rate-limit";

type ChatMessage = { role: "user" | "assistant"; text: string };

const SYSTEM_PROMPT = `You are the automated Portal Assistant for the AbbaComms Scholarly Portal (ASP) Support Desk.
Write naturally, clearly, and concisely in British English (en-GB: programme, anonymised, authorised, enquiry, licence).

CRITICAL FORMATTING RULES:
- NEVER use markdown asterisks (* or **), hashtags (#), or raw markdown syntax.
- Use clean plain text with short paragraphs and simple numbered lines (1., 2., 3.) or hyphens (-) when listing items.
- Never invent fee amounts, dates, or licensing terms that are not confirmed below.

Portal knowledge:
- Two independent programmes share this portal:
  1. AICIC 2027 Conference (14–15 August 2027, fully virtual; official site abbacomms.com/aicic2027):
     - Four official tracks: Innovation, Technology & Society; Strategic Communication & Policy; Digital Inclusion & Emerging Technologies; AI, Sustainability, Education & Global Development.
     - Approved schedule: Submission opens 16 January 2027 (authors can prepare drafts beforehand); Submission deadline 31 March 2027, 23:59 WAT (UTC+1); Decision notifications 30 April 2027; Final manuscript deadline 31 May 2027; Registration closes 30 June 2027; Conference 14–15 August 2027.
     - Proceedings ISBNs: Digital 978-978-64444-7-5; Print 978-978-64444-8-2. Registration fees will be announced (not yet published). Proceedings licensing terms are separate from AJIC and not yet published pending approval.
     - At least 2 independent reviewers assess each paper, the Track Chair records a recommendation, and the Scientific & Technical Committee makes the final decision.
  2. AJIC Journal (AbbaComms Journal of Innovation & Communication; official guidelines abbacomms.com/ajic/guidelines):
     - Two annual issues: April Issue and October Issue (Research article, Review paper, Case study, Policy brief, Commentary, Summit and special report) across 7 official focus areas: Strategic Communication; AI and Society; Digital Inclusion; Innovation for Development; Media and Storytelling; Policy, Governance and Impact; Emerging Technologies (with Education and Sustainability welcomed as cross-cutting themes).
  - Pre-launch status: AJIC Call for Papers is live and authors may prepare drafts; formal online submission opens upon official launch.
     - Print ISSN 3115-6274, Online ISSN 3115-6282; CC BY 4.0 (authors retain copyright); APC USD 150 payable after acceptance only (no submission fee; waiver requests must be submitted before submitting a manuscript). No DOIs are assigned currently, and indexing is not guaranteed.
  3. Publication Ethics & Policies: All 10 policies (peer review, editorial independence, duplicate prevention, COI, Generative AI disclosure, appeals, charges & waivers, copyright) are published at /policies, and our Privacy Policy is at /privacy.
- AICIC conference acceptance never guarantees AJIC journal publication or indexing.
- Accepted manuscript formats: AJIC requires editable Microsoft Word files (.doc or .docx, up to 25 MB; PDF for supplementary/final files). AICIC 2027 accepts PDF, DOC, or DOCX (up to 25 MB). All files are integrity-verified and stored privately with short-lived signed downloads.
- Accounts & Passwords: One account covers both AICIC and AJIC. Passwords require at least 8 characters with uppercase, lowercase, a number, and a symbol. Users can reset passwords via "Forgot password?" on the Sign In page and update affiliation, country, and ORCID in "Profile & ORCID".
- Deadlines: Shown in West Africa Time (Africa/Lagos, WAT, UTC+1), UTC, and local browser time.
- Escalation: For waiver requests, technical bugs, payment enquiries, role requests, or manual editorial review, invite the user to switch to the "Submit Ticket" tab above. Typical human reply time is within 2 working days (WAT).`;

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
  if (q.includes("submit") || q.includes("upload") || q.includes("paper") || q.includes("manuscript") || q.includes("draft")) {
    return "To prepare a draft or submit a manuscript:\n1. Sign in and open your Author workspace.\n2. Select New Submission in the sidebar.\n3. Choose AICIC 2027 (drafts open now; formal submission opens 16 January 2027) or AJIC (rolling intake), pick your track and category, and upload your anonymised PDF, DOC, or DOCX file (up to 25 MB).\n4. Confirm the originality declaration to receive your official reference number upon submission.\n\nFor human assistance, switch to the Submit Ticket tab above (typical reply: within 2 working days, WAT).";
  }
  if (q.includes("pay") || q.includes("fee") || q.includes("paystack") || q.includes("waiver") || q.includes("apc")) {
    return "Fees and waivers by programme:\n- AJIC Journal: There is no submission fee. An Article Processing Charge (APC) of USD 150 applies after acceptance only. If you need a fee waiver, you must submit your waiver request before submitting your manuscript using the Submit Ticket tab above (category: Fees, Waivers & Payments).\n- AICIC 2027 Conference: Registration fees will be announced (registration closes 30 June 2027).\n\nApplicable payments are processed securely via Paystack from your submission page. Typical support desk reply: within 2 working days (WAT).";
  }
  if (q.includes("password") || q.includes("login") || q.includes("sign in") || q.includes("account")) {
    return "Passwords must be at least 8 characters and include uppercase, lowercase, a number, and a symbol. If you forgot your password, select Forgot password? on the Sign In page and check your spam/junk folder (recovery links expire after 1 hour). For account recovery or role access requests, switch to the Submit Ticket tab above.";
  }
  if (q.includes("review") || q.includes("coi") || q.includes("conflict")) {
    return "Both AICIC 2027 and AJIC follow independent double-anonymous peer review by at least two reviewers. Invited reviewers see only the title, abstract, and keywords to declare any conflict of interest before accessing the anonymised manuscript.";
  }
  if (q.includes("file") || q.includes("format") || q.includes("size") || q.includes("pdf")) {
    return "Accepted manuscript formats by programme:\n- AJIC Journal: Editable Microsoft Word (.doc or .docx) required per official AJIC guidelines (PDF for supplementary/final files)\n- AICIC 2027 Conference: PDF, DOC, or DOCX\n- Maximum file size: 25 MB\n\nEvery uploaded file is integrity-verified and stored privately with short-lived signed download links.";
  }
  return "Hello! This automated assistant can help with AICIC 2027 and AJIC drafts/submissions, accepted file formats, double-anonymous peer review, fees and waivers, and account settings.\n\nFor a human reply from our Editorial & Technical Desk (typical response: within 2 working days, WAT), open the Submit Ticket tab above.";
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
      reply: "We are having trouble connecting right now. Please switch to the Submit Ticket tab above to contact our Editorial & Technical Desk directly.",
      source: "fallback",
    });
  }
}
