import Link from "next/link";
import { redirect } from "next/navigation";
import { Header, Footer } from "../chrome";
import { createClient } from "../../lib/supabase/server";
import { AccountSignOut } from "./AccountSignOut";

export const dynamic = "force-dynamic";

const roleNames: Record<string, string> = {
  author: "Author",
  reviewer: "Reviewer",
  chair: "Track Chair",
  editor: "Journal Editor",
  admin: "Administrator",
};

export default async function AccountPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/sign-in");

  const [{ data: profile }, { data: roleRows }] = await Promise.all([
    supabase.from("profiles").select("display_name, affiliation, country").eq("user_id", user.id).maybeSingle(),
    supabase.from("programme_roles").select("programme_code, role, track_id").eq("user_id", user.id),
  ]);
  const roles = roleRows || [];
  const displayName = profile?.display_name || user.email?.split("@")[0] || "Researcher";

  return <><Header/><main className="account-main">
    <section className="account-welcome">
      <div><div className="overline">YOUR ACCOUNT</div><h1>Welcome, {displayName}</h1><p>Signed in as <strong>{user.email}</strong></p></div>
      <AccountSignOut/>
    </section>
    <section className="account-section">
      <div className="account-section-heading"><div><h2>Your portal roles</h2><p>Access is limited to the programmes and assignments shown here.</p></div></div>
      <div className="account-role-grid">
        {roles.map((item: { programme_code: string; role: string; track_id: string | null }, index: number) => <article className="account-role" key={`${item.programme_code}-${item.role}-${index}`}>
          <span className={item.programme_code === "AJIC" ? "account-programme journal" : "account-programme"}>{item.programme_code}</span>
          <h3>{roleNames[item.role] || item.role}</h3>
          <p>{item.role === "reviewer" ? "Reviewer access becomes available when you receive an assignment." : item.role === "author" ? "Manage your submissions and respond to decisions." : item.role === "chair" ? "Track-scoped conference decisions and reviewer progress." : item.role === "editor" ? "Journal screening, reviewer progress and editorial decisions." : "Programme and portal administration."}</p>
        </article>)}
        {!roles.length && <p className="account-empty">Your account is active. Programme roles are being prepared; contact the portal administrator if they do not appear shortly.</p>}
      </div>
    </section>
    <section className="account-section account-notice">
      <div><div className="overline">SUBMISSION WORKSPACE</div><h2>Real submission handling is not open yet</h2><p>Your account is connected, but paper submission and review actions are still being connected to the shared database. Please don’t submit a real manuscript here yet.</p></div>
      <Link className="button outline" href="/workspace/author">Open sample workspace <span aria-hidden="true">→</span></Link>
    </section>
  </main><Footer/></>;
}
