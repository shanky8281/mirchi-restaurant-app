export function minutesSince(d: Date | string | null): number {
  if (!d) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 60000));
}
export function ago(d: Date | string | null): string {
  const m = minutesSince(d);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
