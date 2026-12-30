"use client";

import { createContext, useContext } from "react";

const Prices = createContext(true);

/** Only Administrador and Encargado see prices, the others dishes and counts (seesPrices in lib/roles.ts). The printed cuenta always has them. */
export function PricesProvider({ show, children }: { show: boolean; children: React.ReactNode }) {
  return <Prices.Provider value={show}>{children}</Prices.Provider>;
}

/** Whether this screen shows prices. True where nobody says otherwise, like the web store. */
export const useShowPrices = () => useContext(Prices);
