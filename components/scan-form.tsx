"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition, type FormEvent } from "react";
import { parseRepo } from "@/lib/scanner/repo";

export function useScan() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const input = e.currentTarget.elements.namedItem("repo") as HTMLInputElement;
    const repo = parseRepo(input.value);
    if (!repo) {
      setError("Enter a GitHub address such as github.com/owner/repository.");
      input.focus();
      input.select();
      return;
    }
    setError(null);
    startTransition(() => router.push(`/r/${repo.owner}/${repo.name}`));
  };
  return { submit, error, pending };
}

/** Works without JavaScript through /scan. */
export function ScanForm({ examples = [], onPending }: { examples?: string[]; onPending?: (pending: boolean) => void }) {
  const id = useId();
  const { submit, error, pending } = useScan();
  useEffect(() => onPending?.(pending), [pending, onPending]);

  return (
    <form className="scan-form" action="/scan" noValidate onSubmit={submit}>
      <label htmlFor={id}>GitHub repository</label>
      <div className="scan-row">
        <input id={id} name="repo" type="text" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false}
          placeholder="github.com/owner/repository" aria-invalid={error ? true : undefined} aria-describedby={`${id}-error`} />
        <button className="button" type="submit" disabled={pending}>{pending ? "Opening" : "Scan"}</button>
      </div>
      <p id={`${id}-error`} className="form-error" role="alert">{error}</p>
      {examples.length > 0 && (
        <p className="examples">
          <span>Or open a report:</span>
          {examples.map((r) => <Link key={r} href={`/r/${r}`} prefetch={false}>{r.split("/")[1]}</Link>)}
        </p>
      )}
    </form>
  );
}
