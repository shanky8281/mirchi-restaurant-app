export function NotConnected({ message }: { message?: string }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-bold text-stone-900">Falta configurar</h1>
      <p className="mt-2 text-sm text-stone-600">
        {message ?? "La base de datos no está conectada."} Abre <a className="underline" href="/setup">/setup</a> para crear las tablas e importar los datos de Justo.
      </p>
    </div>
  );
}
