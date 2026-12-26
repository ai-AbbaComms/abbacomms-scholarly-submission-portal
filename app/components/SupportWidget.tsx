"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { formatShortDate, stageTone } from "../../lib/portal-types";
import type { SupportOpenDetail } from "./SupportTriggerButton";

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
  "How do I prepare an AICIC 2027 draft?",
  "What file formats are accepted?",
  "How does double-anonymous review work?",
  "How do AJIC fees and waivers work?",
];

const CATEGORIES = [
  "Submission Issue",
  "Account & Login",
  "Peer Review",
  "Payment & Billing",
  "Technical Bug",
  "General Inquiry",
] as const;

const CATEGORY_LABELS: Record<(typeof CATEGORIES)[number], string> = {
  "Submission Issue": "Submission Issue",
  "Account & Login": "Account & Sign-In",
  "Peer Review": "Peer Review",
  "Payment & Billing": "Fees, Waivers & Payments",
  "Technical Bug": "Technical Bug",
  "General Inquiry": "General & Editorial Enquiry",
};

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
      text: "Hello! This is the automated AbbaComms Portal Assistant. Ask about AICIC 2027 or AJIC draft preparation, guidelines, peer review, or fee waivers — or switch to Submit Ticket to reach our human Editorial & Technical Desk (typical reply: within 2 working days, West Africa Time / WAT).",
    },
  ]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("Submission Issue");
  const [subject, setSubject] = useState("");
  const [submissionRef, setSubmissionRef] = useState("");
  const [message, setMessage] = useState("");
  const [attachChat, setAttachChat] = useState(true);
  const [ticketBusy, setTicketBusy] = useState(false);
  const [ticketError, setTicketError] = useState("");
  const [ticketReceipt, setTicketReceipt] = useState<string | null>(null);
  const [ticketSubmitted, setTicketSubmitted] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [myTickets, setMyTickets] = useState<UserTicket[]>([]);
  const [loadedUser, setLoadedUser] = useState(false);

  const chatListRef = useRef<HTMLDivElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const fabRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const chatTabRef = useRef<HTMLButtonElement>(null);
  const ticketTabRef = useRef<HTMLButtonElement>(null);
  const ticketNameRef = useRef<HTMLInputElement>(null);
  const ticketEmailRef = useRef<HTMLInputElement>(null);
  const ticketSubjectRef = useRef<HTMLInputElement>(null);
  const ticketMessageRef = useRef<HTMLTextAreaElement>(null);

  function closeDrawer() {
    setOpen(false);
    const target = lastTriggerRef.current && document.contains(lastTriggerRef.current)
      ? lastTriggerRef.current
      : fabRef.current;
    requestAnimationFrame(() => target?.focus());
  }

  useEffect(() => {
    function handleOpenSupport(e: Event) {
      const detail = (e as CustomEvent<SupportOpenDetail>).detail || {};
      if (document.activeElement instanceof HTMLElement) {
        lastTriggerRef.current = document.activeElement;
      }
      setOpen(true);
      if (detail.tab) setTab(detail.tab);
      if (detail.category && (CATEGORIES as readonly string[]).includes(detail.category)) {
        setCategory(detail.category as (typeof CATEGORIES)[number]);
      }
      if (detail.subject) {
        setSubject(detail.subject);
      }
      setTicketReceipt(null);
      setTicketError("");
    }
    window.addEventListener("asp:open-support", handleOpenSupport);
    return () => window.removeEventListener("asp:open-support", handleOpenSupport);
  }, []);

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => closeBtnRef.current?.focus());
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeDrawer();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open || tab !== "chat") return;
    if (messages.length <= 1 && !thinking) {
      requestAnimationFrame(() => {
        if (chatListRef.current) chatListRef.current.scrollTop = 0;
      });
      return;
    }
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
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
            "We could not process that right now. Please switch to the Submit Ticket tab above to reach our human administrators.",
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "Connection interrupted. Please switch to the Submit Ticket tab above to reach our Portal Administration team.",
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

  const nameInvalid = (touched.name || ticketSubmitted) && name.trim().length < 2;
  const emailInvalid = (touched.email || ticketSubmitted) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const subjectInvalid = (touched.subject || ticketSubmitted) && subject.trim().length < 3;
  const messageInvalid = (touched.message || ticketSubmitted) && message.trim().length < 10;

  async function handleTicketSubmit(e: FormEvent) {
    e.preventDefault();
    setTicketSubmitted(true);
    setTicketError("");
    setTicketReceipt(null);

    if (name.trim().length < 2) {
      setTicketError("Please complete all required fields marked with * before sending.");
      ticketNameRef.current?.focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setTicketError("Please complete all required fields marked with * before sending.");
      ticketEmailRef.current?.focus();
      return;
    }
    if (subject.trim().length < 3) {
      setTicketError("Please complete all required fields marked with * before sending.");
      ticketSubjectRef.current?.focus();
      return;
    }
    if (message.trim().length < 10) {
      setTicketError("Please complete all required fields marked with * before sending.");
      ticketMessageRef.current?.focus();
      return;
    }

    setTicketBusy(true);
    try {
      const res = await fetch("/api/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          category,
          subject: subject.trim(),
          message: submissionRef.trim()
            ? `[Submission Reference: ${submissionRef.trim()}]\n\n${message.trim()}`
            : message.trim(),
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
      setSubmissionRef("");
      setMessage("");
      setTicketSubmitted(false);
      setTouched({});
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
        <section className="support-drawer" role="dialog" aria-modal="false" aria-label="AbbaComms Support Desk">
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
                <small>
                  {tab === "chat"
                    ? "Automated Assistant · Human Desk Mon–Fri, 09:00–17:00 WAT"
                    : "Human Editorial & Technical Desk · Mon–Fri, 09:00–17:00 WAT (replies within 2 working days)"}
                </small>
              </div>
            </div>
            <div className="support-header-actions">
              <button
                ref={closeBtnRef}
                type="button"
                className="support-close"
                aria-label="Close support desk"
                title="Close"
                onClick={closeDrawer}
              >
                ×
              </button>
            </div>
          </header>

          <div
            className="support-tabs"
            role="tablist"
            aria-label="Support Desk options"
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                const next = tab === "chat" ? "ticket" : "chat";
                setTab(next);
                requestAnimationFrame(() =>
                  (next === "chat" ? chatTabRef.current : ticketTabRef.current)?.focus()
                );
              }
            }}
          >
            <button
              ref={chatTabRef}
              id="support-tab-chat"
              type="button"
              role="tab"
              aria-selected={tab === "chat"}
              aria-controls="support-panel-chat"
              tabIndex={tab === "chat" ? 0 : -1}
              className={tab === "chat" ? "active" : ""}
              onClick={() => setTab("chat")}
            >
              Automated Help
            </button>
            <button
              ref={ticketTabRef}
              id="support-tab-ticket"
              type="button"
              role="tab"
              aria-selected={tab === "ticket"}
              aria-controls="support-panel-ticket"
              tabIndex={tab === "ticket" ? 0 : -1}
              className={tab === "ticket" ? "active" : ""}
              onClick={() => setTab("ticket")}
            >
              Submit Ticket {myTickets.length > 0 ? `(${myTickets.length})` : ""}
            </button>
          </div>

          {tab === "chat" ? (
            <div id="support-panel-chat" role="tabpanel" aria-labelledby="support-tab-chat" className="support-chat-wrap">
              <div className="support-auto-banner">
                <span>Automated guidance</span>
                <button type="button" onClick={() => setTab("ticket")}>
                  Need a human reply? Open ticket →
                </button>
              </div>
              <div ref={chatListRef} className="support-messages" role="log" aria-live="polite" aria-relevant="additions text">
                {messages.map((m, i) => (
                  <div key={i} className={`support-bubble ${m.role}`}>
                    <FormattedMessage text={m.text} />
                  </div>
                ))}
                {thinking && (
                  <div className="support-bubble assistant typing" aria-label="Automated assistant is replying">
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
                <label htmlFor="support-chat-input" className="sr-only">Write your question</label>
                <input
                  id="support-chat-input"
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
            <div id="support-panel-ticket" role="tabpanel" aria-labelledby="support-tab-ticket" className="support-human-wrap">
              {ticketReceipt ? (
                <div className="support-receipt" role="status" aria-live="polite">
                  <span className="upload-badge">TICKET RECEIVED</span>
                  <strong>Reference: {ticketReceipt}</strong>
                  <p>
                    Your enquiry has been routed to our Portal Administration &amp; Editorial Desk. Typical response time: within 2 working days (Africa/Lagos, WAT).
                  </p>
                  <button type="button" className="button outline" onClick={() => setTicketReceipt(null)}>
                    Submit another ticket
                  </button>
                </div>
              ) : (
                <form className="support-ticket-form" onSubmit={handleTicketSubmit} noValidate>
                  <p className="support-human-intro">
                    Reach our human Editorial &amp; Technical Desk for waiver requests, submission issues, or editorial enquiries. <strong>Desk hours: Mon–Fri, 09:00–17:00 WAT · Typical reply: within 2 working days.</strong>
                  </p>
                  <div className="support-field-row">
                    <label>
                      <span>Your name <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span></span>
                      <input
                        ref={ticketNameRef}
                        required
                        minLength={2}
                        autoComplete="name"
                        value={name}
                        aria-invalid={nameInvalid}
                        aria-describedby={nameInvalid ? "support-name-err" : undefined}
                        onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Full name"
                      />
                      {nameInvalid && <small id="support-name-err" className="field-inline-error" role="alert">Enter at least 2 characters.</small>}
                    </label>
                    <label>
                      <span>Email address <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span></span>
                      <input
                        ref={ticketEmailRef}
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        aria-invalid={emailInvalid}
                        aria-describedby={emailInvalid ? "support-email-err" : undefined}
                        onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@university.edu"
                      />
                      {emailInvalid && <small id="support-email-err" className="field-inline-error" role="alert">Enter a valid email address.</small>}
                    </label>
                  </div>
                  <label>
                    <span>Category <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span></span>
                    <select value={category} onChange={(e) => setCategory(e.target.value as (typeof CATEGORIES)[number])}>
                      {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
                    </select>
                  </label>
                  {(category === "Payment & Billing" || /waiver/i.test(subject)) && (
                    <div className="support-privacy-note" role="note">
                      <strong>AJIC Pre-Submission Fee Waiver Checklist:</strong> Please include (1) institutional affiliation &amp; country, (2) intended AJIC article type, (3) brief rationale for waiver/reduction, and (4) confirmation that this request is made <strong>before</strong> submitting your manuscript.
                    </div>
                  )}
                  <label>
                    <span>Submission reference <small className="auth-optional">(optional — leave blank for pre-submission enquiries)</small></span>
                    <input
                      value={submissionRef}
                      onChange={(e) => setSubmissionRef(e.target.value)}
                      placeholder="e.g. AICIC27-0001 or AJIC-0001 (optional)"
                    />
                  </label>
                  <label>
                    <span>Subject <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span></span>
                    <input
                      ref={ticketSubjectRef}
                      required
                      minLength={3}
                      value={subject}
                      aria-invalid={subjectInvalid}
                      aria-describedby={subjectInvalid ? "support-subject-err" : undefined}
                      onBlur={() => setTouched((t) => ({ ...t, subject: true }))}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Brief summary of your enquiry"
                    />
                    {subjectInvalid && <small id="support-subject-err" className="field-inline-error" role="alert">Enter at least 3 characters.</small>}
                  </label>
                  <label>
                    <span>Details <span className="req-star" aria-hidden="true">*</span><span className="sr-only"> (required)</span></span>
                    <textarea
                      ref={ticketMessageRef}
                      required
                      minLength={10}
                      rows={3}
                      value={message}
                      aria-invalid={messageInvalid}
                      aria-describedby={messageInvalid ? "support-message-err" : undefined}
                      onBlur={() => setTouched((t) => ({ ...t, message: true }))}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Include any manuscript reference (e.g. AICIC27-0001) or waiver rationale…"
                    />
                    {messageInvalid && <small id="support-message-err" className="field-inline-error" role="alert">Enter at least 10 characters.</small>}
                  </label>
                  {messages.length > 1 && (
                    <label className="support-check">
                      <input type="checkbox" checked={attachChat} onChange={(e) => setAttachChat(e.target.checked)} />
                      <span>Include my automated help transcript for context</span>
                    </label>
                  )}
                  <p className="support-privacy-note">
                    <strong>Privacy note:</strong> Messages are reviewed by Portal Administration for support only. Do not paste unpublished manuscript full text here.{" "}
                    <Link href="/privacy" onClick={() => setOpen(false)}>Read Privacy Policy</Link>
                  </p>
                  {ticketError && <p className="inline-feedback error" role="alert">{ticketError}</p>}
                  <button type="submit" className="button primary" disabled={ticketBusy}>
                    {ticketBusy ? "Sending ticket…" : "Send to Support Desk"}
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
        ref={fabRef}
        type="button"
        className={`support-fab ${open ? "is-open" : ""}`}
        aria-label={open ? "Close Support Desk" : "Open AbbaComms Support Desk"}
        aria-expanded={open}
        onClick={() => {
          if (open) {
            closeDrawer();
          } else {
            lastTriggerRef.current = fabRef.current;
            setOpen(true);
          }
        }}
      >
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
