"use server";

import { deleteCard, getCardConfig, savedCards, type SavedCard } from "@/lib/cards";
import { clearCustomerCookie, currentCustomer, currentCustomerId, getCustomer, getGoogleClientId, setCustomerCookie, upsertGoogleCustomer, verifyGoogleToken, type Customer } from "@/lib/customers";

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

/** Who is signed in on this browser, and whether Google sign-in is set up. */
export async function storeAccount(): Promise<{ googleClientId: string | null; account: Customer | null }> {
  const [googleClientId, account] = await Promise.all([getGoogleClientId(), currentCustomer()]);
  return { googleClientId, account };
}

export async function signOutCustomer(): Promise<void> {
  await clearCustomerCookie();
}

/** Cards the signed-in customer saved for one-tap payment. */
export async function myCards(): Promise<SavedCard[]> {
  const id = await currentCustomerId();
  return id && (await getCardConfig()).on ? savedCards(id) : [];
}

export async function removeMyCard(cardId: string): Promise<SavedCard[]> {
  const id = await currentCustomerId();
  if (id) await deleteCard(id, String(cardId));
  return myCards();
}
