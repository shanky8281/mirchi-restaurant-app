"use client";

import { useEffect, useState } from "react";

/** Shows one funny quote at a time and moves to the next every few seconds. */
export function Quotes({ quotes }: { quotes: string[] }) {
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(true);
  useEffect(() => {
    if (quotes.length < 2) return;
    const t = setInterval(() => {
      setShown(false);
      setTimeout(() => { setI((n) => (n + 1) % quotes.length); setShown(true); }, 400);
    }, 7000);
    return () => clearInterval(t);
  }, [quotes.length]);
  // First sentence in ivory, the rest in gold
  const [, first, rest] = /^(.*?[.!?»])\s+(.+)$/.exec(quotes[i]) ?? [null, quotes[i], ""];
  return (
    <h1 aria-live="polite" className={`display mt-5 min-h-[11rem] text-balance text-2xl leading-snug transition-opacity duration-400 sm:min-h-[12rem] sm:text-5xl sm:leading-tight ${shown ? "opacity-100" : "opacity-0"}`}>
      {first}{rest && <> <span className="text-brand">{rest}</span></>}
    </h1>
  );
}
