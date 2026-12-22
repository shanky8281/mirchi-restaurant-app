"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { importCustomersFile } from "./actions";
import type { CustomerImportResult, CustomerRow } from "@/lib/customer-import";
import { CLUB } from "@/lib/club-rules";
import { clp } from "@/lib/money";

const btn = "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50";
const SOURCE: Record<string, string> = { justo: "Justo", google: "Google", web: "Web", reserva: "Reserva", club: CLUB.name };
const date = (s: string | null) => (s ? new Date(s).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" }) : "—");

export function ClientesList({ rows, total, search }: { rows: CustomerRow[]; total: number; search: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<CustomerImportResult | null>(null);
  const [showImport, setShowImport] = useState(total === 0);
  const [pending, start] = useTransition();
  const [q, setQ] = useState(search);

  const send = () => {
    if (!file) return;
    const form = new FormData();
    form.set("file", file);
    start(async () => {
      const r = await importCustomersFile(form);
      setResult(r);
      if (r.ok) { setFile(null); if (input.current) input.current.value = ""; }
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); router.push(q.trim() ? `/clientes?q=${encodeURIComponent(q.trim())}` : "/clientes"); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, email o teléfono"
            className="w-full max-w-md rounded-xl border border-stone-300 bg-card px-3 py-2.5 text-sm" />
          <button className={`${btn} bg-stone-900 text-black hover:bg-stone-800`}>Buscar</button>
        </form>
        <button onClick={() => setShowImport((v) => !v)} className={`${btn} border border-stone-300 bg-card text-stone-700 hover:bg-stone-50`}>
          ⬆ Importar de Justo
        </button>
      </div>

      {showImport && (
        <section className="rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
          <h2 className="font-semibold text-stone-900">Importar clientes de Justo</h2>
          <p className="mt-1 text-sm text-stone-500">
            Sube el archivo <b>clientes-justo.json</b>. Se agregan los clientes con su nombre, email, teléfono, pedidos y direcciones.
            Puedes subirlo de nuevo sin problema: los clientes que ya están no se duplican y no se borra nada.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <input ref={input} type="file" accept=".json,application/json" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResult(null); }}
              className="block w-full max-w-sm text-sm text-stone-700 file:mr-3 file:rounded-lg file:border-0 file:bg-stone-100 file:px-3 file:py-2 file:font-semibold file:text-stone-700 hover:file:bg-stone-200" />
            <button disabled={!file || pending} onClick={send} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-500`}>
              {pending ? "Importando…" : "Importar"}
            </button>
          </div>
          {result && (result.ok ? (
            <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
              Listo: {result.created} clientes nuevos, {result.updated} actualizados, {result.addresses} direcciones guardadas.
            </p>
          ) : (
            <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">No se importó nada: {result.error}</p>
          ))}
        </section>
      )}

      <p className="text-sm text-stone-500">
        {search ? `${rows.length} de ${total} clientes` : `${total} clientes`}{rows.length < total && !search ? ` (se muestran los ${rows.length} más recientes)` : ""}
      </p>

      <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-card shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase text-stone-500">
            <tr>
              <th className="px-3 py-2">Cliente</th><th className="px-3 py-2">Contacto</th><th className="px-3 py-2">Dirección</th>
              <th className="px-3 py-2 text-right">Pedidos</th><th className="px-3 py-2 text-right">Total web</th><th className="px-3 py-2">Último pedido</th><th className="px-3 py-2">Cliente desde</th><th className="px-3 py-2">Origen</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((c) => (
              <tr key={c.id} className="align-top">
                <td className="px-3 py-2 font-medium text-stone-900">{c.name || "Sin nombre"}</td>
                <td className="px-3 py-2 text-stone-600">
                  {c.email && <div className="break-all">{c.email}</div>}
                  {c.phone && <a href={`tel:${c.phone}`} className="text-stone-500 hover:underline">{c.phone}</a>}
                </td>
                <td className="px-3 py-2 text-stone-600">{c.address || "—"}{c.addresses > 1 && <span className="text-stone-400"> (+{c.addresses - 1})</span>}</td>
                <td className="px-3 py-2 text-right tabular-nums">{c.orders_count}</td>
                <td className="px-3 py-2 text-right tabular-nums">{c.total_spent ? clp(c.total_spent) : "—"}</td>
                <td className="px-3 py-2 whitespace-nowrap text-stone-600">{date(c.last_order_at)}</td>
                <td className="px-3 py-2 whitespace-nowrap text-stone-600">{date(c.created_at)}</td>
                <td className="px-3 py-2"><span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">{SOURCE[c.source] ?? c.source}</span></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-stone-500">{search ? "Ningún cliente coincide." : "Todavía no hay clientes. Importa la lista de Justo."}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
