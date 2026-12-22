import { NextResponse, type NextRequest } from "next/server";

type ChatMessage = { role: "user" | "assistant"; text: string };

const SYSTEM_PROMPT = `You are the official AI Support Assistant for the AbbaComms Scholarly Submission Portal.
Be concise, courteous, accurate, and scholarly in tone. Answer in clear, short paragraphs or bullet points.

Portal facts you know:
- Two independent programmes share this portal:
  1. AICIC 2027 Conference: Track-based conference papers (Full paper, Short paper, Extended abstract). Reviewed by at least 2 independent reviewers, Track Chair records a recommendation, and the Scientific & Technical Committee records the final decision.
  2. AJIC Journal (AbbaComms Journal of Innovation & Communication): Year-round rolling intake with April and October issues (Research article, Review paper, Case study, Policy brief). Double-anonymous peer review with authorised editorial decisions.
- Conference acceptance at AICIC never guarantees AJIC journal publication or indexing; optional AJIC invitations start a separate journal submission.
- File requirements: PDF, DOC, or DOCX up to 25 MB. Stored privately with short-lived signed downloads.
- Accounts & Passwords: One account works for both AICIC and AJIC. Passwords require at least 8 characters with uppercase, lowercase, a number, and a symbol. Users can reset passwords via "Forgot password?" on the Sign In page and update affiliation/country/ORCID in "Profile & ORCID".
- Roles: New accounts receive Author and Reviewer access. Track Chair, Journal Editor, and Administrator roles are granted only by portal Administrators.
- Reviewers: Invited reviewers see only the title, abstract, and keywords to perform a Conflict-of-Interest (COI) check before accepting. Author identities stay hidden.
- Deadlines: Displayed in West Africa Time (WAT, UTC+1), UTC, and the visitor's local browser timezone.
- Escalation: If the user reports a technical bug, needs a manual role change, wants to dispute a decision, or needs human intervention, instruct them to click "Human Support" below to send a ticket directly to the Portal Administrator.`;

function builtInFallback(question: string): string {
  const q = question.toLowerCase();
  if (q.includes("submit") || q.includes("upload") || q.includes("paper") || q.includes("manuscript")) {
    return "To submit a manuscript:\n1. Sign in (or create an account) and open your **Author** workspace.\n2. Select **New Submission** in the left sidebar.\n3. Choose **AICIC 2027** or **AJIC**, select your track and category, enter metadata, and drag-and-drop your PDF, DOC, or DOCX file (max 25 MB).\n4. Confirm the originality declaration to receive your official reference number immediately.\n\nIf you encounter an error uploading, click **Human Support** below to alert our administrators.";
  }
  if (q.includes("password") || q.includes("login") || q.includes("sign in") || q.includes("account")) {
    return "Passwords require at least **8 characters** including uppercase, lowercase, a number, and a symbol. If you forgot your password, click **Forgot password?** on the Sign In page. For unconfirmed email issues or locked accounts, click **Human Support** below to reach an administrator.";
  }
  if (q.includes("review") || q.includes("coi") || q.includes("conflict")) {
    return "Both AICIC 2027 and AJIC use independent peer review (double-anonymous by default). Invited reviewers first see only the title, abstract, and keywords to declare any Conflict of Interest before accepting and unlocking the blinded manuscript file.";
  }
  if (q.includes("file") || q.includes("format") || q.includes("size") || q.includes("pdf")) {
    return "Accepted manuscript formats are **PDF, DOC, and DOCX** up to **25 MB**. All manuscripts are stored in a private encrypted bucket with short-lived signed download links.";
  }
  return "I can help with AICIC 2027 and AJIC submissions, file formats (PDF/DOC/DOCX up to 25 MB), peer review & COI checks, and account settings.\n\nFor account-specific assistance, role requests, or to report an issue directly to our team, switch to **Human Support** below to open a tracked ticket with the Portal Administrator.";
}

export async function POST(request: NextRequest) {
  try {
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
      parts: [{ text: m.text.slice(0, 2000) }],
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
            temperature: 0.35,
            maxOutputTokens: 500,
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
    const reply = data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim();

    return NextResponse.json({
      reply: reply || builtInFallback(lastUserMessage),
      source: reply ? "gemini" : "fallback",
    });
  } catch {
    return NextResponse.json({
      reply: "I’m having trouble connecting right now. Please click **Human Support** below to submit a ticket directly to our Portal Administrator.",
      source: "fallback",
    });
  }
}
