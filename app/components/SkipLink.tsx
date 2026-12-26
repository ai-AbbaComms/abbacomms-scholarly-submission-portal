"use client";

import type { MouseEvent } from "react";

export function SkipLink() {
  function handleSkip(event: MouseEvent<HTMLAnchorElement>) {
    const target =
      document.getElementById("main-content") ??
      (document.querySelector("main") as HTMLElement | null);
    if (!target) return;

    event.preventDefault();
    if (!target.hasAttribute("tabindex")) {
      target.setAttribute("tabindex", "-1");
    }
    target.focus({ preventScroll: false });
    target.scrollIntoView({ block: "start" });
    if (window.location.hash !== "#main-content") {
      window.history.replaceState(null, "", "#main-content");
    }
  }

  return (
    <a href="#main-content" className="skip-link" onClick={handleSkip}>
      Skip to main content
    </a>
  );
}
