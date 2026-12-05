import Link from "next/link";

const tiles = [
  { href: "/mesas", title: "Mesas", text: "Plano de mesas, abrir cuentas, tomar pedidos y cobrar.", status: "Paso 2" },
  { href: "/delivery", title: "Delivery", text: "Pedidos de Uber Eats, Rappi, PedidosYa y la web en un solo lugar.", status: "Paso 3" },
  { href: "/cocina", title: "Cocina", text: "Pantalla de cocina con los pedidos por preparar.", status: "Paso 2" },
  { href: "/menu", title: "Menú", text: "Productos, categorías, precios y modificadores importados desde Justo.", status: "Listo" },
];

export default function Home() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Bienvenido a Mirchi</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        {tiles.map((t) => (
          <Link key={t.href} href={t.href} className="rounded-xl bg-white p-5 shadow-sm hover:shadow-md transition">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{t.title}</h2>
              <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs text-orange-800">{t.status}</span>
            </div>
            <p className="mt-2 text-sm text-stone-600">{t.text}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
