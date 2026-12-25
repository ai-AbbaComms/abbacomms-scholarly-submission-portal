import type { Metadata } from "next";
import { AuthForm } from "../AuthForm";
import { resolveSafeAuthNext } from "../../../lib/auth-next";

export const metadata: Metadata = {
  title: "Create Researcher Account",
  description: "Create a single AbbaComms Scholarly Portal (ASP) account for AICIC 2027 conference papers and AJIC journal manuscripts.",
  openGraph: {
    title: "Create Researcher Account | AbbaComms Scholarly Portal (ASP)",
    description: "Register once for AICIC 2027 and AJIC drafts, submissions, and peer reviews.",
    url: "https://scholarly.abbacomms.com/auth/sign-up",
  },
};

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; programme?: string }>;
}) {
  const params = await searchParams;
  return (
    <AuthForm
      mode="sign-up"
      nextPath={resolveSafeAuthNext(params.next, params.programme)}
    />
  );
}
