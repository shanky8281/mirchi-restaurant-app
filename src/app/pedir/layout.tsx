import { CustomerChat } from "@/components/CustomerChat";

/** The chat lives here and not in each page, so it stays open while the customer moves around the store. */
export default function PedirLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<CustomerChat /></>;
}
