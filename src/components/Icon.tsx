/** Thin line icons, one style everywhere (staff menu and websites). */
const PATHS = {
  home: "M4 11 12 4l8 7M6 9.5V20h12V9.5M10 20v-6h4v6",
  table: "M3 9h18M5 9l1-3h12l1 3M12 9v11M8 20h8",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8 14h3",
  pin: "M12 21c4.5-5 7-8.3 7-11.5a7 7 0 1 0-14 0C5 12.7 7.5 16 12 21ZM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  kitchen: "M7 13a4 4 0 1 1 1.5-7.6 4 4 0 0 1 7 0A4 4 0 1 1 17 13v7H7v-7ZM7 17h10",
  delivery: "M4 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0ZM16 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0ZM8 17h6l3-7h-3M15 5h3l2 9M4 14V8h7v6",
  menu: "M6 3h12v18H6zM9 8h6M9 12h6M9 16h3",
  box: "M12 3 4 7v10l8 4 8-4V7l-8-4ZM4 7l8 4 8-4M12 11v10",
  chat: "M4 5h16v11H10l-5 4v-4H4z",
  bill: "M6 3v18l2-1.5 2 1.5 2-1.5 2 1.5 2-1.5 2 1.5V3l-2 1.5L14 3l-2 1.5L10 3 8 4.5 6 3ZM9 9h6M9 13h6",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM3 20c0-4 2.5-6 6-6s6 2 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M17.5 14.3c2.3.7 3.5 2.7 3.5 5.7",
  megaphone: "M4 10v4h3l9 4V6l-9 4H4ZM8 14l1 6h2l-1-5M19 10v4",
  chart: "M4 4v16h16M8 16v-4M12 16V8M16 16v-6",
  shield: "M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6l-7-3ZM9.5 12l2 2 3.5-4",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  exit: "M14 4h5v16h-5M4 12h10M10 8l4 4-4 4",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3.5 2",
  bag: "M5 8h14l1 13H4L5 8ZM9 8V6a3 3 0 0 1 6 0v2",
  card: "M3 6h18v12H3zM3 10h18M7 15h3",
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c0-4.5 3.5-6.5 8-6.5s8 2 8 6.5",
  more: "M4 7h16M4 12h16M4 17h16",
  power: "M12 3v9M6.3 6.8a8 8 0 1 0 11.4 0",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20",
  flame: "M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3.5 2-4.5.5 1.5 1 2 2 2.5 0-3 .5-6 2-9Z",
  print: "M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z",
  phone: "M7 3h10v18H7zM11 18h2",
  wifi: "M3 9.5a13 13 0 0 1 18 0M6.2 13a8.4 8.4 0 0 1 11.6 0M9.3 16.3a4 4 0 0 1 5.4 0M12 19.5v.01",
  star: "m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8L12 3.5Z",
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[name]} /></svg>;
}

/** Headline in two tones: the second half in yellow. */
export function TwoTone({ text }: { text: string }) {
  const words = text.trim().split(/\s+/);
  const cut = Math.ceil(words.length / 2);
  const rest = words.slice(cut).join(" ");
  return <>{words.slice(0, cut).join(" ")}{rest && <> <span className="text-brand">{rest}</span></>}</>;
}
