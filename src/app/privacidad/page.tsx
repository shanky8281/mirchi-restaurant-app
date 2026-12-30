import { ThemeSwitch } from "@/components/Theme";
import { getT } from "@/lib/lang";
import { BRAND, WEBSITE_ICONS } from "@/lib/brand";
import { CLUB } from "@/lib/club-rules";
import { AdChoiceBox } from "@/app/pedir/AdTags";
import { LangSwitch } from "@/components/Lang";
import { CustomerChat } from "@/components/CustomerChat";

export const metadata = { ...WEBSITE_ICONS, title: `Política de privacidad · ${BRAND.name}` };

export default async function Privacidad() {
  const tr = await getT();
  return (
    <>
    <article className="mx-auto max-w-2xl space-y-4 rounded-2xl border border-stone-200 bg-card p-6 text-sm leading-relaxed text-stone-700 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <h1 className="text-2xl font-bold text-stone-900">{tr("Política de privacidad")}</h1>
        <div className="flex shrink-0 items-center gap-1.5"><ThemeSwitch /><LangSwitch /></div>
      </div>
      <p>{tr("Esta aplicación es el sistema interno de pedidos de {0} ({1}, Santiago, Chile). La usa solo el personal del restaurante para gestionar mesas, cocina y pedidos de delivery.", BRAND.name, BRAND.company)}</p>
      <h2 className="font-semibold text-stone-900">{tr("Datos que tratamos")}</h2>
      <p>{tr("Cuando recibimos un pedido de una aplicación de delivery (por ejemplo Uber Eats) guardamos lo necesario para prepararlo y entregarlo: nombre del cliente, teléfono de contacto entregado por la plataforma, dirección o tipo de entrega, productos, notas y montos.")}</p>
      <p>{tr("Si pides en nuestra tienda web y entras con tu cuenta de Google, recibimos de Google tu nombre, tu correo y tu foto de perfil, y guardamos además el teléfono y la dirección que escribas al pedir, para no pedírtelos de nuevo. Puedes salir de tu cuenta en la tienda cuando quieras. Si pagas con Getnet, le enviamos tu nombre, teléfono y correo (el de Google o el que escribas) para procesar el pago; si pagas con Mercado Pago, le enviamos tu nombre y correo.")}</p>
      <p>{tr("Si escribes a nuestro asistente virtual (en la tienda web o por WhatsApp), guardamos la conversación para responderte y tomar tu pedido. Las respuestas las genera un servicio de inteligencia artificial de Anthropic, que recibe el texto del chat y los datos que escribas en él solo para ese fin. Nuestro equipo también puede leer la conversación y responderte.")}</p>
      <p>{tr("Si te unes a {0}, el club de Casa Aji y Mirchi, guardamos tu nombre, teléfono, correo y cumpleaños si los das, y las compras que hagas en los dos restaurantes, para sumar tus {1} y darte tus premios. Los dos restaurantes ven estos datos. Solo te enviamos promociones si lo aceptas.", CLUB.name, CLUB.points)}</p>
      <p>{tr("Cuando haces un pedido en la tienda web, anotamos si llegaste por un anuncio, una búsqueda u otra página, y el nombre de la campaña, para saber qué publicidad nos sirve.")}</p>
      <p>{tr("Solo si aceptas, usamos además cookies de Google y de Meta (Facebook e Instagram). Reciben las páginas que ves en la tienda, si agregas platos o compras, y el monto, y pueden usarlo para mostrarte anuncios nuestros. No les enviamos tu nombre, teléfono, correo, dirección ni los platos que pediste. Puedes cambiar tu decisión aquí:")}</p>
      <AdChoiceBox />
      <h2 className="font-semibold text-stone-900">{tr("Para qué los usamos")}</h2>
      <p>{tr("Para preparar, entregar y registrar el pedido, para recordar tus datos en tu próximo pedido y para la contabilidad del local. No vendemos ni compartimos estos datos con terceros, salvo los servicios necesarios para atenderte (pagos, despacho, asistente virtual), las cookies de anuncios que aceptes o cuando la ley lo exige.")}</p>
      <h2 className="font-semibold text-stone-900">{tr("Cuánto tiempo los guardamos")}</h2>
      <p>{tr("El tiempo necesario para la operación del local y lo que exige la normativa tributaria chilena.")}</p>
      <h2 className="font-semibold text-stone-900">{tr("Contacto")}</h2>
      <p>{tr("Para consultas o para pedir la eliminación de tus datos, escríbenos a través de los canales de contacto publicados en {0}.", BRAND.domain)}</p>
    </article>
    <CustomerChat />
    </>
  );
}
