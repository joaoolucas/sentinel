"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Mark } from "./server-iris";
import { useScan } from "./scan-form";

const LINKS = [
  { href: "/ranking", label: "Ranking" },
  { href: "/config", label: "Check a config" },
  { href: "/methodology", label: "Method" },
];

export function Header() {
  const path = usePathname();
  return (
    <header className="bar">
      <Link href="/" className="brand" aria-label="Sentinel home"><Mark /><span>Sentinel</span></Link>
      <nav aria-label="Main">
        {LINKS.map((l) => <Link key={l.href} href={l.href} aria-current={path === l.href ? "page" : undefined}>{l.label}</Link>)}
      </nav>
      {path !== "/" && <BarScan key={path} />}
    </header>
  );
}

/** Compact scan field on inner pages. The slash key moves focus here, unless the page has its own search. */
function BarScan() {
  const { submit, error, pending } = useScan();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || target.closest("input, textarea, select")) return;
      e.preventDefault();
      (document.querySelector<HTMLInputElement>("[data-slash]") ?? input.current)?.focus();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  return (
    <form className="bar-scan" action="/scan" noValidate onSubmit={submit}>
      <input ref={input} name="repo" type="text" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false}
        aria-label="GitHub repository to scan" aria-invalid={error ? true : undefined} placeholder={error ? "Use owner/repository" : "owner/repository"} />
      <button type="submit" disabled={pending}>{pending ? "Opening" : "Scan"}</button>
      <span className="visually-hidden" role="alert">{error}</span>
    </form>
  );
}
