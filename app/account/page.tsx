import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import { AppShell } from "../components/AppShell";
import { ProfileEditor } from "./ProfileEditor";
import type { PortalRole, ProgrammeCode } from "../../lib/portal-types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Profile & ORCID",
  description: "Manage your researcher display name, institutional affiliation, country, and authenticated ORCID iD.",
};

type RoleRow = {
  programme_code: ProgrammeCode;
  role: PortalRole;
  track_id: string | null;
  suspended_at?: string | null;
};

const WORKSPACE_LABELS: Record<PortalRole, string> = {
  author: "Author workspace",
  reviewer: "Reviewer workspace",
  chair: "Track Chair workspace",
  editor: "Journal Editor workspace",
  committee: "Scientific Committee workspace",
  production: "Production Desk",
  admin: "Portal Administration",
};

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ orcid?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/sign-in?next=%2Faccount");

  const [{ data: profile }, { data: roleRows }] = await Promise.all([
    supabase.from("profiles").select("display_name, affiliation, country, orcid").eq("user_id", user.id).maybeSingle(),
    supabase.from("programme_roles").select("programme_code, role, track_id, suspended_at").eq("user_id", user.id),
  ]);

  const allRoles = (roleRows || []) as RoleRow[];
  const activeRoles = allRoles.filter((r) => !r.suspended_at);
  const suspendedRoles = allRoles.filter((r) => Boolean(r.suspended_at));
  const availableRoles = Array.from(new Set(activeRoles.map((r) => r.role)));
  if (!availableRoles.length) availableRoles.push("author");

  const displayName = profile?.display_name?.trim() || user.email?.split("@")[0] || "Researcher";
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const verifiedOrcidId = typeof meta.orcid_verified_id === "string" ? meta.orcid_verified_id : "";
  const orcidVerified = Boolean(meta.orcid_verified && verifiedOrcidId && profile?.orcid === verifiedOrcidId);

  return (
    <AppShell
      activeRole="account"
      availableRoles={availableRoles}
      activeSection="account"
      pageTitle="Profile & ORCID"
      breadcrumb="Account / Profile"
      userName={displayName}
      userEmail={user.email || ""}
      headerAction={<Link href="/workspace/author?section=new" className="button primary">+ New submission</Link>}
    >
      <section className="app-card">
        <div className="app-card-head">
          <div>
            <h2>Researcher profile</h2>
            <p>Your display name, institutional affiliation, and ORCID iD appear on submissions and editorial records.</p>
          </div>
          <span className={`status-pill ${user.email_confirmed_at ? "green" : "gold"}`}>
            {user.email_confirmed_at ? "Verified email" : "Email pending"}
          </span>
        </div>

        <ProfileEditor
          initial={{
            display_name: profile?.display_name || displayName,
            affiliation: profile?.affiliation || "",
            country: profile?.country || "",
            orcid: profile?.orcid || "",
          }}
          orcidVerified={orcidVerified}
          orcidBanner={params.orcid || null}
        />
      </section>

      <section className="app-card">
        <div className="app-card-head">
          <div>
            <h2>Assigned workspaces ({availableRoles.length})</h2>
            <p>Use the role switcher in the left sidebar or open an active workspace directly below.</p>
          </div>
        </div>
        <div className="account-staff-links">
          {availableRoles.map((roleKey) => {
            const progs = Array.from(new Set(activeRoles.filter((r) => r.role === roleKey).map((r) => r.programme_code))).join(" · ");
            const label = WORKSPACE_LABELS[roleKey] || "Workspace";
            return (
              <Link className="account-staff-link" href={`/workspace/${roleKey}`} key={roleKey}>
                <span>
                  <small>{progs || "AICIC · AJIC"}</small>
                  <strong>{label}</strong>
                </span>
                <b aria-hidden="true">→</b>
              </Link>
            );
          })}
        </div>
        {suspendedRoles.length > 0 && (
          <p className="muted-note" style={{ marginTop: 12 }}>
            Suspended role assignment(s):{" "}
            {suspendedRoles.map((r) => `${r.programme_code} ${WORKSPACE_LABELS[r.role] || r.role}`).join(", ")}.
            Contact an Administrator if this requires review.
          </p>
        )}
      </section>
    </AppShell>
  );
}
