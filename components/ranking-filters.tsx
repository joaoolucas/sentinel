"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useTransition, type ReactNode } from "react";

/**
 * A plain GET form that also applies itself on change.
 * Without JavaScript, the Apply button in <noscript> does the same.
 */
export function LiveFilters({ values, filters, children }: { values: Record<string, string>; filters: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [pending, startTransition] = useTransition();
  useEffect(() => () => clearTimeout(timer.current), []);

  // The address can change without the form, through a link or the back button. Follow it, but never overwrite what is being typed.
  const address = JSON.stringify(values);
  useLayoutEffect(() => {
    const now = JSON.parse(address) as Record<string, string>;
    for (const field of form.current!.elements as Iterable<Element>) {
      if (field instanceof HTMLInputElement && field.type === "radio") field.checked = field.value === now[field.name];
      else if ((field instanceof HTMLInputElement || field instanceof HTMLSelectElement) && field !== document.activeElement) field.value = now[field.name];
    }
  }, [address]);

  const apply = () => {
    clearTimeout(timer.current);
    const query = new URLSearchParams();
    for (const [k, v] of new FormData(form.current!)) if (v && !(k === "sort" && v === "stars")) query.set(k, String(v));
    startTransition(() => router.replace(`/ranking${query.size ? `?${query}` : ""}`, { scroll: false }));
  };

  return (
    <div data-pending={pending || undefined} aria-busy={pending}>
      <form
        ref={form}
        className="filters"
        action="/ranking"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
        onChange={(e) => {
          clearTimeout(timer.current);
          if ((e.target as unknown as HTMLInputElement).type === "search") timer.current = setTimeout(apply, 220);
          else apply();
        }}
      >
        {filters}
        <noscript><button className="button" type="submit">Apply</button></noscript>
      </form>
      {children}
    </div>
  );
}
