"use client";

import { useState } from "react";

export function CopyReferenceButton({ reference }: { reference: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <button type="button" className="copy-ref-btn" onClick={copy} title="Copy reference number">
      {copied ? "✓ Copied" : "Copy ID"}
    </button>
  );
}
