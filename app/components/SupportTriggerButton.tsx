"use client";

export type SupportOpenDetail = {
  tab?: "chat" | "ticket";
  category?: string;
  subject?: string;
};

export function SupportTriggerButton({
  label,
  className = "button outline",
  tab = "ticket",
  category = "Payment & Billing",
  subject = "",
}: {
  label: string;
  className?: string;
  tab?: "chat" | "ticket";
  category?: string;
  subject?: string;
}) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        window.dispatchEvent(
          new CustomEvent<SupportOpenDetail>("asp:open-support", {
            detail: { tab, category, subject },
          })
        );
      }}
    >
      {label}
    </button>
  );
}
