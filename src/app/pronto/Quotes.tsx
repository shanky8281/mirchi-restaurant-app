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
  return (
    <h1 aria-live="polite" className={`mt-6 min-h-[7.5rem] text-balance text-3xl font-extrabold leading-tight transition-opacity duration-400 sm:min-h-[9rem] sm:text-5xl ${shown ? "opacity-100" : "opacity-0"}`}>
      “{quotes[i]}”
    </h1>
  );
}
