"use client";

import { useId, useState, type ReactNode } from "react";

/** A word with an explanation. Opens on hover, focus and tap. Escape closes it. */
export function Term({ children, tip, end = false }: { children: ReactNode; tip: ReactNode; end?: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span
      className={`term${end ? " end" : ""}`}
      data-open={open || undefined}
      tabIndex={0}
      aria-describedby={id}
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
    >
      {children}
      <span className="term-tip" role="tooltip" id={id}>{tip}</span>
    </span>
  );
}
