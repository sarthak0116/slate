import os from "node:os";
import path from "node:path";

/** One guest for the whole run (guest.setup.ts). Supabase allows only about 30 anonymous sign-ins an hour
 *  from one address, so tests that only need "a guest" load this session instead of starting their own. */
export const GUEST_STATE = path.join(os.tmpdir(), "slate-e2e-guest.json");
