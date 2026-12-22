"use client";

export function PrintReceiptButton() {
  return (
    <button type="button" className="button primary no-print" onClick={() => window.print()}>
      Print / Save Official PDF Receipt
    </button>
  );
}
