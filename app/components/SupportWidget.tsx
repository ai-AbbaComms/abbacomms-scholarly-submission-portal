"use client";

import { usePathname } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { formatShortDate, stageTone } from "../../lib/portal-types";

type ChatMessage = { role: "user" | "assistant"; text: string };
type UserTicket = {
  id: string;
  reference: string;
  category: string;
  subject: string;
  status: string;
  admin_response: string | null;
  created_at: string;
};

const QUICK_PROMPTS = [
  "How do I submit to AICIC 2027?",
  "What file formats are accepted?",
  "How does peer review work?",
  "How do Paystack fees work?",
];

const CATEGORIES = [
  "Submission Issue",
  "Account & Login",
  "Peer Review",
  "Payment & Billing",
  "Technical Bug",
  "General Inquiry",
] as const;

function FormattedMessage({ text }: { text: string }) {
  const blocks = text
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/^\s*\*\s+/gm, "- ")
    .split(/\n\n+/);

  return (
    <div className="support-msg-content">
      {blocks.map((block, bIdx) => {
        const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
        const isBulletList = lines.length > 0 && lines.every((l) => /^[-•]\s+/.test(l));
        const isNumberedList = lines.length > 0 && lines.every((l) => /^\d+\.\s+/.test(l));

        if (isBulletList) {
          return (
            <ul key={bIdx}>
              {lines.map((l, i) => (
                <li key={i}>{l.replace(/^[-•]\s+/, "")}</li>
              ))}
            </ul>
          );
        }
        if (isNumberedList) {
          return (
            <ol key={bIdx}>
              {lines.map((l, i) => (
                <li key={i}>{l.replace(/^\d+\.\s+/, "")}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={bIdx}>
            {lines.join(" ")}
          </p>
        );
      })}
    </div>
  );
}

export function SupportWidget() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"chat" | "ticket">("chat");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      text: "Hello! Welcome to the AbbaComms Support Desk. Ask any question about AICIC 2027, AJIC submissions, peer review, or payments — or switch to Submit Ticket above to reach an administrator directly.",
    },
  ]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("Submission Issue");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [attachChat, setAttachChat] = useState(true);
  const [ticketBusy, setTicketBusy] = useState(false);
  const [ticketError, setTicketError] = useState("");
  const [ticketReceipt, setTicketReceipt] = useState<string | null>(null);
  const [myTickets, setMyTickets] = useState<UserTicket[]>([]);
  const [loadedUser, setLoadedUser] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && tab === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, thinking, open, tab]);

  useEffect(() => {
    if (!open || loadedUser) return;
    fetch("/api/support/tickets")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { tickets?: UserTicket[]; user?: { name: string; email: string } | null } | null) => {
        if (!data) return;
        if (data.user) {
          setName((prev) => prev || data.user!.name);
          setEmail((prev) => prev || data.user!.email);
        }
        if (Array.isArray(data.tickets)) setMyTickets(data.tickets);
        setLoadedUser(true);
      })
      .catch(() => {});
  }, [open, loadedUser]);

  async function sendChat(text: string) {
    const clean = text.trim();
    if (!clean || thinking) return;

    const nextMessages: ChatMessage[] = [...messages, { role: "user", text: clean }];
    setMessages(nextMessages);
    setInput("");
    setThinking(true);

    try {
      const res = await fetch("/api/support/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: nextMessages, pathname }),
      });
      const data = (await res.json()) as { reply?: string };
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text:
            data.reply ||
            "We could not process that right now. Please switch to the Submit Ticket tab above to reach our administrators.",
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "Connection interrupted. Please switch to the Submit Ticket tab above to reach our Portal Administrator.",
        },
      ]);
    } finally {
      setThinking(false);
    }
  }

  function handleChatSubmit(e: FormEvent) {
    e.preventDefault();
    void sendChat(input);
  }

  async function handleTicketSubmit(e: FormEvent) {
    e.preventDefault();
    setTicketError("");
    setTicketReceipt(null);
    setTicketBusy(true);
    try {
      const res = await fetch("/api/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          category,
          subject,
          message,
          pageUrl: pathname,
          chatContext: attachChat && messages.length > 1 ? messages.slice(-8) : [],
        }),
      });
      const data = (await res.json()) as { reference?: string; error?: string };
      if (!res.ok || !data.reference) {
        setTicketError(data.error || "Could not submit your support request.");
        return;
      }
      setTicketReceipt(data.reference);
      setSubject("");
      setMessage("");
      fetch("/api/support/tickets")
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { tickets?: UserTicket[] } | null) => {
          if (d?.tickets) setMyTickets(d.tickets);
        })
        .catch(() => {});
    } catch {
      setTicketError("Network error. Please try again.");
    } finally {
      setTicketBusy(false);
    }
  }

  return (
    <div className="support-root">
      {open && (
        <section className="support-drawer" role="dialog" aria-label="AbbaComms Support Desk">
          <header className="support-header">
            <div className="support-header-id">
              <span className="support-emblem" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
                  <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
                </svg>
              </span>
              <div>
                <strong>AbbaComms Support Desk</strong>
                <small>Editorial &amp; Technical Assistance</small>
              </div>
            </div>
            <button type="button" className="support-close" aria-label="Close support desk" onClick={() => setOpen(false)}>
              ×
            </button>
          </header>

          <div className="support-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "chat"}
              className={tab === "chat" ? "active" : ""}
              onClick={() => setTab("chat")}
            >
              Live Help
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "ticket"}
              className={tab === "ticket" ? "active" : ""}
              onClick={() => setTab("ticket")}
            >
              Submit Ticket {myTickets.length > 0 ? `(${myTickets.length})` : ""}
            </button>
          </div>

          {tab === "chat" ? (
            <div className="support-chat-wrap">
              <div className="support-messages">
                {messages.map((m, i) => (
                  <div key={i} className={`support-bubble ${m.role}`}>
                    <FormattedMessage text={m.text} />
                  </div>
                ))}
                {thinking && (
                  <div className="support-bubble assistant typing" aria-label="Support specialist is typing">
                    <span /><span /><span />
                  </div>
                )}
                {messages.length === 1 && !thinking && (
                  <div className="support-prompts">
                    {QUICK_PROMPTS.map((q) => (
                      <button key={q} type="button" onClick={() => void sendChat(q)}>
                        {q}
                      </button>
                    ))}
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <form className="support-input-bar" onSubmit={handleChatSubmit}>
                <input
                  type="text"
                  placeholder="Write your question here…"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={thinking}
                />
                <button type="submit" disabled={thinking || !input.trim()} aria-label="Send message">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="22" y1="2" x2="11" y2="13" />
                    <polygon points="22 2 15 22 11 13 2 9 22 2" />
                  </svg>
                </button>
              </form>
            </div>
          ) : (
            <div className="support-human-wrap">
              {ticketReceipt ? (
                <div className="support-receipt">
                  <span className="upload-badge">TICKET RECEIVED</span>
                  <strong>Reference: {ticketReceipt}</strong>
                  <p>
                    Your request has been routed directly to the Portal Administration team. You can track responses here and by email.
                  </p>
                  <button type="button" className="button outline" onClick={() => setTicketReceipt(null)}>
                    Submit another ticket
                  </button>
                </div>
              ) : (
                <form className="support-ticket-form" onSubmit={handleTicketSubmit}>
                  <p className="support-human-intro">
                    Need manual review from a human administrator? Submit a tracked ticket below.
                  </p>
                  <div className="support-field-row">
                    <label>
                      <span>Your name</span>
                      <input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" />
                    </label>
                    <label>
                      <span>Email</span>
                      <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@university.edu" />
                    </label>
                  </div>
                  <label>
                    <span>Category</span>
                    <select value={category} onChange={(e) => setCategory(e.target.value as (typeof CATEGORIES)[number])}>
                      {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Subject</span>
                    <input required minLength={3} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Brief summary of your request" />
                  </label>
                  <label>
                    <span>Details</span>
                    <textarea required minLength={10} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Include any manuscript reference (e.g. AICIC27-0001) or payment reference…" />
                  </label>
                  {messages.length > 1 && (
                    <label className="support-check">
                      <input type="checkbox" checked={attachChat} onChange={(e) => setAttachChat(e.target.checked)} />
                      <span>Include my recent chat conversation for context</span>
                    </label>
                  )}
                  {ticketError && <p className="inline-feedback error" role="alert">{ticketError}</p>}
                  <button type="submit" className="button primary" disabled={ticketBusy}>
                    {ticketBusy ? "Sending ticket…" : "Send to Administrator"}
                  </button>
                </form>
              )}

              {myTickets.length > 0 && (
                <div className="support-my-tickets">
                  <h4>Your tickets</h4>
                  {myTickets.map((t) => (
                    <article key={t.id} className="support-ticket-mini">
                      <div className="support-ticket-mini-head">
                        <strong>{t.reference}</strong>
                        <span className={`status-pill ${stageTone(t.status === "Resolved" ? "Accepted" : t.status === "Closed" ? "Completed" : "Screening")}`}>
                          {t.status}
                        </span>
                      </div>
                      <p>{t.subject}</p>
                      {t.admin_response && (
                        <div className="support-admin-reply">
                          <strong>Administrator:</strong> {t.admin_response}
                        </div>
                      )}
                      <small>{formatShortDate(t.created_at)} · {t.category}</small>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <button
        type="button"
        className={`support-fab ${open ? "is-open" : ""}`}
        aria-label={open ? "Close Support Desk" : "Open AbbaComms Support Desk"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="support-fab-dot" aria-hidden="true" />
        {open ? (
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
            <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
          </svg>
        )}
      </button>
    </div>
  );
}
