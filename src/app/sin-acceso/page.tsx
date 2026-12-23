import { getT } from "@/lib/lang";
import { logout } from "../login/actions";

/** Signed in, but the role has no section enabled. */
export default async function SinAcceso() {
  const tr = await getT();
  return (
    <div className="mx-auto mt-16 max-w-sm space-y-4 rounded-3xl border border-stone-200 bg-card p-8 text-center shadow-sm">
      <p className="text-4xl">🔒</p>
      <h1 className="text-xl font-bold text-stone-900">{tr("Sin secciones disponibles")}</h1>
      <p className="text-sm text-stone-500">{tr("Tu usuario no tiene permisos para ninguna sección. Pide a un administrador que los active en Equipo.")}</p>
      <form action={logout}><button className="w-full rounded-xl bg-stone-900 py-3 font-bold text-black">{tr("Cambiar de usuario")}</button></form>
    </div>
  );
}
