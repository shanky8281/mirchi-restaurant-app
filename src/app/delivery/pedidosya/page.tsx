import { PartnerSetup } from "../PartnerSetup";

export default function PedidosYaPage() {
  return (
    <PartnerSetup
      name="PedidosYa" color="#fa0050"
      steps={[
        <>Pide a tu ejecutivo de PedidosYa integrar tus pedidos con tu propio sistema (POS). Primero piden firmar un <b>acuerdo de confidencialidad (NDA)</b>.</>,
        <>Completa la solicitud de credenciales en <b>integrar.pedidosya.com</b> (“Get started”). Te pedirán una clave pública PGP para enviarte la contraseña cifrada: avísame y la generamos juntos.</>,
        <>Cuando aprueben, te envían usuario y contraseña de pruebas. Con eso conectamos la app y los pedidos llegan solos a <b>Pendientes</b>.</>,
      ]}
      links={[{ href: "https://integrar.pedidosya.com/es/documentation", label: "Integraciones PedidosYa" }]}
    />
  );
}
