export async function NotConnected({ message }: { message?: string }) {
  const tr = await getT();
  return (
    <div className="rounded-2xl border border-stone-200 bg-card p-6 shadow-sm">
      <h1 className="text-xl font-bold text-stone-900">{tr("Falta configurar")}</h1>
      <p className="mt-2 text-sm text-stone-600">
        {tr("{0} Abre", tr(message ?? "La base de datos no está conectada."))}{" "}<a className="underline" href="/setup">/setup</a>{" "}{tr("para crear las tablas e importar los datos de Justo.")}
      </p>
    </div>
  );
}import { getT } from "@/lib/lang";

