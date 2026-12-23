"use client";
import { useT } from "@/components/Lang";
import { useState, useTransition } from "react";
import { PERMISSIONS, ROLES, ADMIN_ONLY, DEFAULT_ROLE_PERMISSIONS, roleLabel, type Role } from "@/lib/roles";
import { saveStaffAction, deleteStaffAction, saveRolesAction, type StaffInput } from "./actions";

export type StaffRow = { id: string; name: string; role: string; active: boolean; hasPin: boolean; lastLogin: string | null };
type Props = { staff: StaffRow[]; roles: Record<string, string[]>; hasAdmin: boolean; meId: string; master: boolean };

const box = "rounded-2xl border border-stone-200 bg-card p-5 shadow-sm";
const when = (loc: string, iso: string | null) => iso ? new Date(iso).toLocaleString(loc, { timeZone: "America/Santiago", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

export function Team({ staff, roles, hasAdmin, meId }: Props) {
  const tr = useT();
  const [editing, setEditing] = useState<StaffInput | null>(null);
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold text-stone-900">{tr("Equipo")}</h1>
        <button onClick={() => setEditing({ name: "", role: "garzon", pin: "", active: true })}
          className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-black">{tr("+ Agregar persona")}</button>
      </div>

      {!hasAdmin && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <b>{tr("Primer paso:")}</b>{" "}{tr("crea tu propio usuario con rol")}{" "}<b>{tr("Administrador")}</b>{" "}{tr("y tu PIN. Desde ese momento la contraseña antigua del local deja de funcionar y cada persona entra con su propio PIN. Si alguna vez olvidas tu PIN, entra con la clave maestra (SETUP_KEY).")}
        </div>
      )}

      <section className={box}>
        <h2 className="mb-3 font-semibold text-stone-900">{tr("👥 Personas")}</h2>
        {staff.length === 0 ? <p className="text-sm text-stone-500">{tr("Todavía no hay nadie. Agrega a tu equipo con un PIN para cada persona.")}</p> : (
          <ul className="divide-y divide-stone-100">
            {staff.map((s) => (
              <li key={s.id} className={`flex flex-wrap items-center gap-3 py-3 ${s.active ? "" : "opacity-50"}`}>
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-stone-900 font-bold text-black">{s.name.slice(0, 1).toUpperCase()}</span>
                <div className="mr-auto">
                  <div className="font-semibold text-stone-900">{s.name}{s.id === meId && <span className="ml-2 text-xs font-normal text-stone-400">{tr("(tú)")}</span>}</div>
                  <div className="text-xs text-stone-500">{tr(roleLabel(s.role))} · {s.active ? tr("último ingreso {0}", when(tr.locale, s.lastLogin)) : tr("desactivado")}{!s.hasPin && " " + tr("· sin PIN")}</div>
                </div>
                <button onClick={() => setEditing({ id: s.id, name: s.name, role: s.role, pin: "", active: s.active })}
                  className="rounded-xl border border-stone-300 px-3 py-1.5 text-sm font-semibold text-stone-700">{tr("Editar")}</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <RoleMatrix roles={roles} />

      {editing && <StaffDialog value={editing} self={editing.id === meId} onClose={() => setEditing(null)} />}
    </div>
  );
}

function StaffDialog({ value, self, onClose }: { value: StaffInput; self: boolean; onClose: () => void }) {
  const tr = useT();
  const [v, setV] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    const r = await saveStaffAction(v);
    if (r.ok) onClose(); else setError(r.error);
  });
  const remove = () => {
    if (!v.id || !confirm(tr("¿Borrar a {0}?", v.name))) return;
    start(async () => { const r = await deleteStaffAction(v.id!); if (r.ok) onClose(); else setError(r.error); });
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center" onClick={onClose}>
      <div className="w-full max-w-md space-y-4 rounded-3xl bg-card p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold text-stone-900">{v.id ? tr("Editar persona") : tr("Agregar persona")}</h2>
        <label className="block text-sm font-medium text-stone-700">{tr("Nombre")}
          <input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} autoFocus
            className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2.5" placeholder={tr("Ej: Juan")} />
        </label>
        <div className="text-sm font-medium text-stone-700">{tr("Rol")}
          <div className="mt-1 grid gap-2">
            {ROLES.map((r) => (
              <label key={r.key} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${v.role === r.key ? "border-brand bg-brand/10 text-brand" : "border-stone-200"}`}>
                <input type="radio" name="role" checked={v.role === r.key} onChange={() => setV({ ...v, role: r.key })} className="mt-1" />
                <span><span className="block font-semibold text-stone-900">{tr(r.label)}</span><span className="text-xs font-normal text-stone-500">{tr(r.hint)}</span></span>
              </label>
            ))}
          </div>
        </div>
        <label className="block text-sm font-medium text-stone-700">{v.id ? tr("Nuevo PIN (déjalo vacío para no cambiarlo)") : tr("PIN (4 a 8 números)")}
          <input value={v.pin ?? ""} onChange={(e) => setV({ ...v, pin: e.target.value.replace(/\D/g, "").slice(0, 8) })} inputMode="numeric"
            className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2.5 font-mono tracking-widest" placeholder="••••" />
        </label>
        {!self && (
          <label className="flex items-center gap-2 text-sm text-stone-700">
            <input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />{" "}{tr("Activo (puede entrar)")}
          </label>
        )}
        {error && <p className="text-sm text-red-700">{tr(error)}</p>}
        <div className="flex gap-2">
          {v.id && !self && <button disabled={pending} onClick={remove} className="rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600">{tr("Borrar")}</button>}
          <button onClick={onClose} className="ml-auto rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700">{tr("Cancelar")}</button>
          <button disabled={pending} onClick={save} className="rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-black disabled:opacity-60">{tr("Guardar")}</button>
        </div>
      </div>
    </div>
  );
}

function RoleMatrix({ roles }: { roles: Record<string, string[]> }) {
  const tr = useT();
  const [map, setMap] = useState(roles);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const dirty = JSON.stringify(map) !== JSON.stringify(roles);
  const toggle = (role: Role, perm: string) => setMap((m) => ({ ...m, [role]: m[role].includes(perm) ? m[role].filter((p) => p !== perm) : [...m[role], perm] }));
  const save = () => start(async () => {
    const r = await saveRolesAction(map);
    setMsg(r.ok ? tr("Permisos guardados ✓") : r.error);
    if (r.ok) setTimeout(() => setMsg(null), 2000);
  });
  return (
    <section className={box}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="mr-auto font-semibold text-stone-900">{tr("🔐 Qué puede hacer cada rol")}</h2>
        {msg && <span className="text-sm text-stone-600">{tr(msg)}</span>}
        <button onClick={() => setMap(Object.fromEntries(ROLES.map((r) => [r.key, [...DEFAULT_ROLE_PERMISSIONS[r.key]]])))}
          className="rounded-xl border border-stone-300 px-3 py-1.5 text-sm text-stone-700">{tr("Valores iniciales")}</button>
        <button disabled={!dirty || pending} onClick={save} className="rounded-xl bg-brand px-4 py-1.5 text-sm font-semibold text-black disabled:opacity-40">{tr("Guardar permisos")}</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-stone-200 text-left">
              <th className="py-2 pr-3 font-medium text-stone-500">{tr("Permiso")}</th>
              {ROLES.map((r) => <th key={r.key} className="px-2 py-2 text-center font-semibold text-stone-800">{tr(r.label)}</th>)}
            </tr>
          </thead>
          <tbody>
            {PERMISSIONS.map((p) => (
              <tr key={p.key} className="border-b border-stone-100">
                <td className="py-2 pr-3"><span className="block font-medium text-stone-900">{tr(p.label)}</span><span className="text-xs text-stone-500">{tr(p.hint)}</span></td>
                {ROLES.map((r) => {
                  const fixed = r.key === "admin" || ADMIN_ONLY.includes(p.key);
                  const on = r.key === "admin" || (!ADMIN_ONLY.includes(p.key) && (map[r.key] ?? []).includes(p.key));
                  return (
                    <td key={r.key} className="px-2 py-2 text-center">
                      <input type="checkbox" className="h-5 w-5 accent-brand" checked={on} disabled={fixed} onChange={() => toggle(r.key, p.key)} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-stone-500">{tr("El Administrador siempre tiene todo. Los cambios aplican de inmediato a todos los equipos, sin volver a entrar.")}</p>
    </section>
  );
}
