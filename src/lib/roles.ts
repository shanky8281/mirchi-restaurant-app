// Staff roles and what each one may do. Shared by the server (checks) and the browser (menus, buttons).

import type { IconName } from "@/components/Icon";

export const PERMISSIONS = [
  { key: "mesas", label: "Tomar pedidos", hint: "Abrir mesas y cuentas de mostrador, reservas, agregar productos, enviar a cocina, cambiar de mesa" },
  { key: "cocina", label: "Cocinar", hint: "Cocinar. La pantalla Cocina también la usa quien toma pedidos, entrega o cobra" },
  { key: "entregar", label: "Entregar a la mesa", hint: "En Mesas: ve lo que cocina marcó Listo y lo marca Servido" },
  { key: "delivery", label: "Pedidos delivery", hint: "Aceptar o rechazar, marcar listo y entregado, crear pedidos manuales, pedir repartidor" },
  { key: "cobrar", label: "Cobrar y cerrar cuentas", hint: "Registrar pagos y propina, cerrar la cuenta, emitir boleta" },
  { key: "descuentos", label: "Descuentos y anular pagos", hint: "Aplicar descuentos a una cuenta y anular un pago registrado" },
  { key: "anular", label: "Anular", hint: "Anular cuentas completas y productos que ya salieron a cocina" },
  { key: "ventas", label: "Ver ventas del día", hint: "Ventas de hoy, por cobrar y ticket promedio en el Dashboard" },
  { key: "cuentas", label: "Historial de cuentas", hint: "Lista de todas las cuentas cerradas y anuladas" },
  { key: "reportes", label: "Reportes", hint: "Reportes de ventas y descargas a Excel" },
  { key: "menu", label: "Menú y precios", hint: "Editar platos, precios, categorías, opciones y el horario del local" },
  { key: "inventario", label: "Inventario", hint: "Ver el stock, contar a mano, anotar compras y mermas" },
  { key: "recetas", label: "Recetas e ingredientes", hint: "Editar recetas e ingredientes del inventario, igualar el stock proyectado al conteo" },
  { key: "clientes", label: "Clientes", hint: "Ver e importar clientes" },
  { key: "marketing", label: "Marketing", hint: "Campañas de email y WhatsApp" },
  { key: "ajustes", label: "Ajustes e integraciones", hint: "Uber, Rappi, tienda web y pagos, boletas SII, cuenta impresa, sonidos" },
  { key: "equipo", label: "Equipo", hint: "Crear usuarios, cambiar PIN y permisos" },
] as const;

export type Permission = (typeof PERMISSIONS)[number]["key"];

export const ROLES = [
  { key: "admin", label: "Administrador", hint: "Control total de todos los módulos" },
  { key: "encargado", label: "Encargado", hint: "Maneja el local: todo menos integraciones y el equipo" },
  { key: "cajero", label: "Cajero", hint: "Toma pedidos, cobra, cierra cuentas y emite boletas" },
  { key: "garzon", label: "Garzón", hint: "Toma pedidos, envía a cocina y entrega. No cobra ni toca precios" },
  { key: "cocina", label: "Cocina", hint: "La pantalla de cocina y el conteo de inventario" },
] as const;

export type Role = (typeof ROLES)[number]["key"];

const ALL = PERMISSIONS.map((p) => p.key) as Permission[];

/** Starting permissions of each role. The Administrador always has everything; the rest can be changed in Equipo. */
export const DEFAULT_ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  admin: ALL,
  encargado: ALL.filter((p) => p !== "ajustes" && p !== "equipo"),
  cajero: ["mesas", "entregar", "delivery", "cobrar", "descuentos", "ventas", "cuentas", "clientes"],
  garzon: ["mesas", "entregar", "delivery"],
  cocina: ["cocina", "inventario"],
};

/** Permissions only the Administrador can have, so nobody else can lock the owner out. */
export const ADMIN_ONLY: Permission[] = ["equipo"];

/** Who takes orders for both restaurants and gets the button to change app (Shanky, 2026-12-29). The others see only their own. */
export const canSwitchApp = (role: string) => role === "encargado" || role === "garzon";
/** Only Administrador and Encargado see prices on screen; the others see dishes and counts (Shanky, 2026-12-30). Whoever may charge still sees what is left to pay on the cuenta. */
export const seesPrices = (s: { role: string }) => s.role === "admin" || s.role === "encargado";
/** The waiter's first page is what has to be delivered, not the Dashboard (Shanky, 2026-12-31). */
export const homeIsDelivering = (s: { role: string; perms: readonly string[] }) => s.role === "garzon" && s.perms.includes("entregar");
/** The order chat (/tomar) is only for the waiter (Shanky, 2027-01-02). */
export const takesOrdersByChat = (s: { role: string; perms: readonly string[] }) => s.role === "garzon" && s.perms.includes("mesas");
export const CHAT_PAGE = { href: "/tomar", label: "Pedir", icon: "chat" as IconName, any: ["mesas"] as Permission[] };
/** Everybody in the daily service sees Cocina and moves an order on: Listo, then delivered (Shanky, 2027-01-02). */
export const KITCHEN: Permission[] = ["cocina", "mesas", "entregar", "delivery", "cobrar"];
export const isRole = (r: unknown): r is Role => ROLES.some((x) => x.key === r);
export const roleLabel = (r: string) => ROLES.find((x) => x.key === r)?.label ?? r;

/** Pages of the staff app, in menu order (Dashboard, Mesas, Delivery and Cocina first: the owner's choice), with what each one needs (any of the listed permissions). */
export const PAGES: { href: string; label: string; icon: IconName; any: Permission[] }[] = [
  { href: "/", label: "Dashboard", icon: "home", any: ["mesas", "delivery", "cobrar"] },
  { href: "/mesas", label: "Mesas", icon: "table", any: ["mesas", "cobrar", "entregar"] },
  { href: "/pedidos", label: "Delivery", icon: "delivery", any: ["delivery"] },
  { href: "/cocina", label: "Cocina", icon: "kitchen", any: KITCHEN },
  { href: "/reservas", label: "Reservas", icon: "calendar", any: ["mesas", "cobrar"] },
  { href: "/inventario", label: "Inventario", icon: "box", any: ["inventario", "recetas"] },
  { href: "/menu", label: "Menú", icon: "menu", any: ["menu"] },
  { href: "/horario", label: "Horario", icon: "clock", any: ["menu", "ajustes"] },
  { href: "/chatbot", label: "Chatbot", icon: "chat", any: ["delivery", "ajustes"] },
  { href: "/cuentas", label: "Cuentas", icon: "bill", any: ["cuentas"] },
  { href: "/clientes", label: "Clientes", icon: "people", any: ["clientes"] },
  { href: "/marketing", label: "Marketing", icon: "megaphone", any: ["marketing"] },
  { href: "/reportes", label: "Reportes", icon: "chart", any: ["reportes"] },
  { href: "/equipo", label: "Equipo", icon: "shield", any: ["equipo"] },
];

export const canAny = (perms: readonly string[], any: readonly Permission[]) => any.some((p) => perms.includes(p));
/** First page this person may open (where they land after login). */
export const homeFor = (perms: readonly string[]) => PAGES.find((p) => canAny(perms, p.any))?.href ?? "/sin-acceso";
