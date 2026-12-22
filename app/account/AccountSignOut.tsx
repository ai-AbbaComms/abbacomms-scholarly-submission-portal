"use client";

import { createClient } from "../../lib/supabase/client";

export function AccountSignOut() {
  async function signOut() {
    await createClient().auth.signOut();
    window.location.assign("/auth/sign-in");
  }
  return <button className="account-signout" onClick={signOut}>Sign out</button>;
}
