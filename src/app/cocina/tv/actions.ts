"use server";

import { currentStaff, startSession } from "@/lib/auth";
import { canAny } from "@/lib/roles";

/** The kitchen TV stays signed in: its 30 days start again while the screen is in use. Never for the master key. */
export async function keepTvSignedIn() {
  const s = await currentStaff();
  if (s && !s.master && canAny(s.perms, ["cocina"])) await startSession(s.id);
}
