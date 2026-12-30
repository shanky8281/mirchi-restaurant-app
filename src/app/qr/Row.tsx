import { Icon, type IconName } from "@/components/Icon";

export const ROW = "block w-full rounded-[16px] bg-white p-3.5 text-left text-[#1b1b1a] active:bg-[#f4f3f1]";

/** One white line of the page: icon, name, and what a tap does. */
export function Row({ icon, title, action, strong }: { icon: IconName; title: string; action: string; strong?: boolean }) {
  return (
    <span className="flex items-center gap-3.5">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[12px] bg-[#e3efe9] text-[#0b6b4a]"><Icon name={icon} className="h-6 w-6 [stroke-width:2]" /></span>
      <span className="min-w-0 flex-1 text-lg font-bold leading-tight">{title}</span>
      <span className={`max-w-[45%] text-right text-[15px] leading-tight ${strong ? "font-medium text-[#0b6b4a]" : "text-[#5f5d5a]"}`}>{action}</span>
    </span>
  );
}
