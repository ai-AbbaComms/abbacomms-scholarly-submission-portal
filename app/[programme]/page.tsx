import Link from "next/link";
import { notFound } from "next/navigation";
import { Header, Footer } from "../chrome";

const programmes = {
  aicic: {
    label: "Conference", title: "AICIC Conference", subtitle: "Conference paper submission and review",
    description: "Prepare a paper for an AICIC conference edition. Conference tracks, dates and submission requirements are set for each edition.",
    steps: ["Choose the conference edition and track.", "Prepare your paper using the conference guidelines.", "Submit your paper for assessment and follow the committee decision."],
    url: "https://abbacomms.com/aicic2026/", link: "View conference information"
  },
  ajic: {
    label: "Journal", title: "AJIC Journal", subtitle: "Journal manuscript submission and editorial review",
    description: "Submit original scholarship to the AbbaComms Journal of Innovation & Communication. The journal accepts manuscripts throughout the year.",
    steps: ["Read the journal’s author guidelines.", "Prepare your manuscript and supporting information.", "Submit for editorial screening and independent peer review."],
    url: "https://abbacomms.com/ajic/guidelines/", link: "Read AJIC author guidelines"
  }
} as const;

export default async function ProgrammePage({ params }: { params: Promise<{ programme: string }> }) {
  const { programme } = await params;
  if (programme !== "aicic" && programme !== "ajic") notFound();
  const item = programmes[programme];
  return <><Header /><main className="section programme-page">
    <Link className="back-link" href="/">← All submission pathways</Link>
    <div className="overline">{item.label} pathway</div>
    <h1>{item.title}</h1><p className="lead">{item.description}</p>
    <div className="programme-panel">
      <h2>{item.subtitle}</h2>
      <ol>{item.steps.map(step => <li key={step}>{step}</li>)}</ol>
      <a className="button primary" href={item.url}>{item.link} ↗</a>
    </div>
    <p className="note">The shared submission service is being prepared. Please use the existing programme pages for current submission instructions.</p>
  </main><Footer /></>;
}
