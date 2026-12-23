"use client";
import { useT } from "@/components/Lang";
import { useTransition } from "react";
import { setMenuRole } from "../pos-actions";
import type { MenuRoles as Roles } from "@/lib/pos";

export function MenuRoles({ menus, roles }: { menus: { id: string; name: string }[]; roles: Roles }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const set = (id: string, role: "mesa" | "delivery" | "hidden" | "visible") => start(() => setMenuRole(id, role));
  return (
    <section className="rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
      <h2 className="font-semibold text-stone-900">{tr("Listas de precios de Justo")}</h2>
      <p className="mt-1 text-sm text-stone-500">{tr("Las mesas cobran con una lista y la web/delivery con otra. Las ocultas no se usan en ninguna parte.")}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {menus.map((m) => {
          const hidden = roles.hidden.includes(m.id);
          const isMesa = roles.mesa === m.id, isDel = roles.delivery === m.id;
          return (
            <div key={m.id} className={`rounded-xl border p-4 ${hidden ? "border-dashed border-stone-300 bg-stone-50" : "border-stone-200"}`}>
              <div className="flex items-center justify-between">
                <span className={`font-semibold ${hidden ? "text-stone-400 line-through" : "text-stone-900"}`}>{m.name}</span>
                <span className="flex gap-1">
                  {isMesa && <span className="rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-black">{tr("Mesas")}</span>}
                  {isDel && <span className="rounded-full bg-stone-900 px-2 py-0.5 text-[11px] font-semibold text-black">{tr("Web/Delivery")}</span>}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {!hidden && !isMesa && <button disabled={pending} onClick={() => set(m.id, "mesa")} className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-stone-700">{tr("Usar en mesas")}</button>}
                {!hidden && !isDel && <button disabled={pending} onClick={() => set(m.id, "delivery")} className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-stone-700">{tr("Usar en web/delivery")}</button>}
                {!isMesa && !isDel && (hidden
                  ? <button disabled={pending} onClick={() => set(m.id, "visible")} className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-stone-700">{tr("Mostrar")}</button>
                  : <button disabled={pending} onClick={() => set(m.id, "hidden")} className="rounded-lg border border-red-200 px-2.5 py-1.5 text-red-600">{tr("Ocultar")}</button>)}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
