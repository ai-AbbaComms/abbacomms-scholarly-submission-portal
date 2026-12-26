import type { Metadata } from "next";
import Link from "next/link";
import { Header, Footer } from "../chrome";
import { createClient } from "../../lib/supabase/server";
import { PublicCatalogueView } from "../components/PublicCatalogueView";
import type { ProgrammeCode, PublicCatalogueEdition } from "../../lib/portal-types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Published Issues & Proceedings Catalogue",
  description:
    "Browse official published issues of the AbbaComms Journal of Innovation & Communication (AJIC) and published conference proceedings of AICIC.",
  openGraph: {
    title: "Published Issues & Proceedings Catalogue | AbbaComms Scholarly Portal (ASP)",
    description:
      "Official published editions, ISSNs, ISBNs, and bibliographic records for AJIC Journal and AICIC Conference Proceedings.",
    url: "https://scholarly.abbacomms.com/catalogue",
  },
};

export default async function CataloguePage({
  searchParams,
}: {
  searchParams: Promise<{ programme?: string; q?: string }>;
}) {
  const params = await searchParams;
  const rawProg = (params.programme || "").toUpperCase();
  const initialProgramme: "ALL" | ProgrammeCode =
    rawProg === "AJIC" || rawProg === "AICIC" ? rawProg : "ALL";
  const initialQuery = (params.q || "").trim().slice(0, 120);

  let userEmail: string | null = null;
  let editions: PublicCatalogueEdition[] = [];

  try {
    const supabase = await createClient();
    const [{ data: { user } }, { data: rpcEditions }] = await Promise.all([
      supabase.auth.getUser(),
      supabase.rpc("public_published_catalogue", { p_programme: null }),
    ]);
    userEmail = user?.email ?? null;
    if (Array.isArray(rpcEditions)) {
      editions = (rpcEditions as PublicCatalogueEdition[]).map((ed) => ({
        ...ed,
        items: Array.isArray(ed.items) ? ed.items : [],
      }));
    }
  } catch {
    // Render clean fallback state if Supabase is unavailable during build/offline preview
  }

  return (
    <>
      <Header initialUserEmail={userEmail} />
      <main id="main-content" tabIndex={-1} className="section programme-page catalogue-page">
        <nav className="page-breadcrumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Published Catalogue</span>
        </nav>
        <div className="overline">Published Scholarly Archive</div>
        <h1>Published Issues &amp; Proceedings Catalogue</h1>
        <p className="lead">
          Official published editions of the AbbaComms Journal of Innovation &amp; Communication (AJIC) and the AbbaComms International Conference on Innovation &amp; Communication (AICIC). Only formally published editions and published records appear in this catalogue.
        </p>

        <PublicCatalogueView
          editions={editions}
          initialProgramme={initialProgramme}
          initialQuery={initialQuery}
        />

        <p className="note" style={{ marginTop: 28 }}>
          Preparing a manuscript draft? Review{" "}
          <Link href="/ajic" className="inline-text-link">AJIC Journal guidelines</Link>,{" "}
          <Link href="/aicic" className="inline-text-link">AICIC 2027 Conference dates</Link>, or{" "}
          <Link href="/policies" className="inline-text-link">Publication Ethics &amp; Policies</Link>.
        </p>
      </main>
      <Footer />
    </>
  );
}
