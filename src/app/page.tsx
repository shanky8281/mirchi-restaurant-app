import Link from "next/link";

const tiles = [
  { href: "/mesas", icon: "🍽️", title: "Mesas", text: "Plano de mesas, tomar pedidos, cobrar y cerrar cuentas." },
  { href: "/cocina", icon: "👨‍🍳", title: "Cocina", text: "Pedidos por preparar, con tiempos." },
  { href: "/delivery", icon: "🛵", title: "Delivery", text: "Uber Eats, Rappi y PedidosYa (próximamente)." },
  { href: "https://qr.mirchi.cl/casa-aji-menu.html", icon: "📋", title: "Menú", text: "Carta de Casa Aji para clientes." },
  { href: "/menu", icon: "💲", title: "Precios", text: "Productos importados de Justo y lista de precios para mesas." },
];

export default function Home() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-stone-900">Hola 👋</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {tiles.map((t) => (
          <Link key={t.href} href={t.href} {...(t.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="group rounded-2xl border border-stone-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="grid h-12 w-12 place-items-center rounded-xl bg-red-50 text-2xl">{t.icon}</div>
            <h2 className="mt-4 text-lg font-semibold text-stone-900">{t.title}</h2>
            <p className="mt-1 text-sm text-stone-500">{t.text}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
