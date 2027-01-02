import { getT } from "@/lib/lang";
import { PartnerSetup } from "../PartnerSetup";

export default async function PedidosYaPage() {
  const tr = await getT();
  return (
    <PartnerSetup
      name="PedidosYa" color="#fa0050"
      steps={[
        <>{tr("Pide a tu ejecutivo de PedidosYa integrar tus pedidos con tu propio sistema (POS). Primero piden firmar un")}{" "}<b>{tr("acuerdo de confidencialidad (NDA)")}</b>.</>,
        <>{tr("Completa la solicitud de credenciales en")}{" "}<b>{tr("integrar.pedidosya.com")}</b>{" "}{tr("(“Get started”). Te pedirán una clave pública PGP para enviarte la contraseña cifrada: avísame y la generamos juntos.")}</>,
        <>{tr("Cuando aprueben, te envían usuario y contraseña de pruebas. Con eso conectamos la app y los pedidos llegan solos a")}{" "}<b>{tr("Pendientes")}</b>.</>,
      ]}
      links={[{ href: "https://integrar.pedidosya.com/es/documentation", label: tr("Integraciones PedidosYa") }]}
    />
  );
}
