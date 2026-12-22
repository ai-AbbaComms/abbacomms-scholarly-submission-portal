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
  "How does double-anonymous review work?",
  "I need help from an Administrator",
];

const CATEGORIES = [
  "Submission Issue",
  "Account & Login",
  "Peer Review",
  "Technical Bug",
  "General Inquiry",
] as const;

export function SupportWidget() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"ai" | "human">("ai");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      text: "Welcome to the AbbaComms Scholarly Portal. Ask me anything about AICIC 2027, AJIC submissions, peer review, or your account — or escalate directly to a human administrator anytime.",
    },
  ]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);

  // Human support ticket state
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
    if (open && tab === "ai") {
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

    if (clean.toLowerCase().includes("human") && clean.toLowerCase().includes("administrator")) {
      setTab("human");
      return;
    }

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
            "I couldn't process that right now. Please use Human Support below to contact our Portal Administrator.",
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "Connection interrupted. Please click Human Support below to submit a ticket directly to our administrators.",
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
      // Refresh user tickets list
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
        <section className="support-drawer" role="dialog" aria-label="Portal Support Assistant">
          <header className="support-header">
            <div className="support-header-id">
              <span className="support-emblem" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
                  <path d="M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16z" />
                </svg>
              </span>
              <div>
                <strong>AbbaComms Assistant</strong>
                <small>AI Help &amp; Human Support</small>
              </div>
            </div>
            <button type="button" className="support-close" aria-label="Close support assistant" onClick={() => setOpen(false)}>
              ×
            </button>
          </header>

          <div className="support-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "ai"}
              className={tab === "ai" ? "active" : ""}
              onClick={() => setTab("ai")}
            >
              AI Assistant
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "human"}
              className={tab === "human" ? "active" : ""}
              onClick={() => setTab("human")}
            >
              Human Support {myTickets.length > 0 ? `(${myTickets.length})` : ""}
            </button>
          </div>

          {tab === "ai" ? (
            <div className="support-chat-wrap">
              <div className="support-messages">
                {messages.map((m, i) => (
                  <div key={i} className={`support-bubble ${m.role}`}>
                    {m.text}
                  </div>
                ))}
                {thinking && (
                  <div className="support-bubble assistant typing" aria-label="Assistant is typing">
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
                  placeholder="Ask about AICIC 2027, AJIC, or your account…"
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

              <div className="support-escalate-bar">
                <span>Need a human administrator?</span>
                <button type="button" onClick={() => setTab("human")}>
                  Contact Human Support →
                </button>
              </div>
            </div>
          ) : (
            <div className="support-human-wrap">
              {ticketReceipt ? (
                <div className="support-receipt">
                  <span className="upload-badge">TICKET RECEIVED</span>
                  <strong>Reference: {ticketReceipt}</strong>
                  <p>
                    Your support request has been sent directly to the Portal Administration team. You will receive updates here and by email.
                  </p>
                  <button type="button" className="button outline" onClick={() => setTicketReceipt(null)}>
                    Submit another request
                  </button>
                </div>
              ) : (
                <form className="support-ticket-form" onSubmit={handleTicketSubmit}>
                  <p className="support-human-intro">
                    Send your complaint, technical issue, or role request directly to the Portal Administrator.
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
                    <input required minLength={3} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Brief summary of your issue" />
                  </label>
                  <label>
                    <span>Describe your issue</span>
                    <textarea required minLength={10} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Include any manuscript reference (e.g. AICIC27-0001) or error details…" />
                  </label>
                  {messages.length > 1 && (
                    <label className="support-check">
                      <input type="checkbox" checked={attachChat} onChange={(e) => setAttachChat(e.target.checked)} />
                      <span>Attach my recent AI chat conversation for Admin context</span>
                    </label>
                  )}
                  {ticketError && <p className="inline-feedback error" role="alert">{ticketError}</p>}
                  <button type="submit" className="button primary" disabled={ticketBusy}>
                    {ticketBusy ? "Sending to Administrator…" : "Send to Human Support"}
                  </button>
                </form>
              )}

              {myTickets.length > 0 && (
                <div className="support-my-tickets">
                  <h4>Your support tickets</h4>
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
                          <strong>Admin reply:</strong> {t.admin_response}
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
        aria-label={open ? "Close Portal Support Assistant" : "Open Portal Support Assistant"}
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
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
            <path d="M12 7.5l.8 2.2L15 10.5l-2.2.8L12 13.5l-.8-2.2L9 10.5l2.2-.8L12 7.5z" fill="currentColor" stroke="none" />
          </svg>
        )}
      </button>
    </div>
  );
}
