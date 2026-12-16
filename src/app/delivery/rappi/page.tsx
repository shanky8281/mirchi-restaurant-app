import { PartnerSetup } from "../PartnerSetup";

export default function RappiPage() {
  return (
    <PartnerSetup
      name="Rappi" color="#ff441f"
      steps={[
        <>Pide a tu ejecutivo de Rappi (o al soporte de aliados) acceso a la <b>Rappi Partners API</b> para integrar pedidos en tu propio sistema (“integración directa”).</>,
        <>Rappi asigna un <b>Technical Account Manager</b> que crea tu integración y te entrega un <b>client_id</b> y un <b>client_secret</b>, primero de pruebas.</>,
        <>Con esas credenciales conectamos la app: los pedidos llegan solos a <b>Pendientes</b>, se aceptan o rechazan desde aquí (Rappi da 6 minutos) y se marcan listos para el repartidor.</>,
      ]}
      links={[{ href: "https://dev-portal.rappi.com/en/", label: "Portal de desarrolladores de Rappi" }]}
    />
  );
}
