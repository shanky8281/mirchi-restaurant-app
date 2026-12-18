import { BRAND } from "@/lib/brand";

export const metadata = { title: `Política de privacidad · ${BRAND.name}` };

export default function Privacidad() {
  return (
    <article className="mx-auto max-w-2xl space-y-4 rounded-2xl border border-stone-200 bg-white p-6 text-sm leading-relaxed text-stone-700 shadow-sm">
      <h1 className="text-2xl font-bold text-stone-900">Política de privacidad</h1>
      <p>Esta aplicación es el sistema interno de pedidos de {BRAND.name} ({BRAND.company}, Santiago, Chile). La usa solo el personal del restaurante para gestionar mesas, cocina y pedidos de delivery.</p>
      <h2 className="font-semibold text-stone-900">Datos que tratamos</h2>
      <p>Cuando recibimos un pedido de una aplicación de delivery (por ejemplo Uber Eats) guardamos lo necesario para prepararlo y entregarlo: nombre del cliente, teléfono de contacto entregado por la plataforma, dirección o tipo de entrega, productos, notas y montos.</p>
      <p>Si pides en nuestra tienda web y entras con tu cuenta de Google, recibimos de Google tu nombre, tu correo y tu foto de perfil, y guardamos además el teléfono y la dirección que escribas al pedir, para no pedírtelos de nuevo. Puedes salir de tu cuenta en la tienda cuando quieras.</p>
      <h2 className="font-semibold text-stone-900">Para qué los usamos</h2>
      <p>Para preparar, entregar y registrar el pedido, para recordar tus datos en tu próximo pedido y para la contabilidad del local. No vendemos ni compartimos estos datos con terceros, salvo cuando la ley lo exige.</p>
      <h2 className="font-semibold text-stone-900">Cuánto tiempo los guardamos</h2>
      <p>El tiempo necesario para la operación del local y lo que exige la normativa tributaria chilena.</p>
      <h2 className="font-semibold text-stone-900">Contacto</h2>
      <p>Para consultas o para pedir la eliminación de tus datos, escríbenos a través de los canales de contacto publicados en {BRAND.domain}.</p>
    </article>
  );
}
