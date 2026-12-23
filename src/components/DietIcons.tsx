"use client";

import { useT } from "@/components/Lang";
import { DIETS } from "@/lib/diet";

const LABEL: Record<string, string> = Object.fromEntries(DIETS.map((d) => [d.key, d.label]));

/** One diet icon: vegan (green leaf), vegetarian (leaf with check) or gluten-free (crossed-out wheat). */
export function DietIcon({ diet, className = "h-6 w-6" }: { diet: string; className?: string }) {
  const tr = useT();
  const title = tr(LABEL[diet] ?? diet);
  if (diet === "vegano") return (
    <svg viewBox="0 0 32 32" className={className} role="img" aria-label={title}>
      <title>{title}</title>
      <circle cx="16" cy="16" r="15" fill="#16a34a" />
      <path d="M9 22c0-8 5-13 14-13 0 9-5 14-12 14" fill="#fff" />
      <path d="M9 24c3-5 6-8 10-11" stroke="#16a34a" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
  if (diet === "vegetariano") return (
    <svg viewBox="0 0 32 32" className={className} role="img" aria-label={title}>
      <title>{title}</title>
      <circle cx="16" cy="16" r="14" fill="#fff" stroke="#16a34a" strokeWidth="2.5" />
      <path d="M9.5 16.5l4.5 4.5 9-10" stroke="#16a34a" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20 6.5c3 0 5 1.5 5.5 4-2.5.5-5-.5-5.5-4z" fill="#16a34a" />
    </svg>
  );
  if (diet === "sin_gluten") return (
    <svg viewBox="0 0 32 32" className={className} role="img" aria-label={title}>
      <title>{title}</title>
      <circle cx="16" cy="16" r="14" fill="#fff" stroke="#dc2626" strokeWidth="2.5" />
      <g fill="#b45309">
        <path d="M16 25V9" stroke="#b45309" strokeWidth="1.6" />
        <ellipse cx="13.2" cy="12" rx="2" ry="3" transform="rotate(-30 13.2 12)" />
        <ellipse cx="18.8" cy="12" rx="2" ry="3" transform="rotate(30 18.8 12)" />
        <ellipse cx="13.2" cy="16.5" rx="2" ry="3" transform="rotate(-30 13.2 16.5)" />
        <ellipse cx="18.8" cy="16.5" rx="2" ry="3" transform="rotate(30 18.8 16.5)" />
        <ellipse cx="16" cy="8" rx="1.6" ry="2.6" />
      </g>
      <path d="M7 25L25 7" stroke="#dc2626" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
  return null;
}

/** The diet icons of a dish, in a row. */
export function DietIcons({ diet, className = "h-6 w-6" }: { diet?: string[]; className?: string }) {
  if (!diet?.length) return null;
  return (
    <span className="inline-flex items-center gap-1">
      {DIETS.filter((d) => diet.includes(d.key)).map((d) => <DietIcon key={d.key} diet={d.key} className={className} />)}
    </span>
  );
}
