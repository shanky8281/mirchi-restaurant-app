"use server";

import { clearCustomerCookie, getCustomer, getGoogleClientId, setCustomerCookie, upsertGoogleCustomer, verifyGoogleToken, type Customer } from "@/lib/customers";

/** "Continuar con Google": checks Google's token, saves the customer and keeps them signed in on this browser. */
export async function signInWithGoogle(credential: string): Promise<{ ok: true; customer: Customer } | { ok: false; error: string }> {
  try {
    const clientId = await getGoogleClientId();
    if (!clientId) return { ok: false, error: "El ingreso con Google no está activado." };
    const id = await upsertGoogleCustomer(await verifyGoogleToken(credential, clientId));
    await setCustomerCookie(id);
    const customer = await getCustomer(id);
    return customer ? { ok: true, customer } : { ok: false, error: "No pudimos iniciar tu sesión." };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "No pudimos iniciar tu sesión." };
  }
}

export async function signOutCustomer(): Promise<void> {
  await clearCustomerCookie();
}
