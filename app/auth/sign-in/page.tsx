import type { Metadata } from "next";
import { AuthForm } from "../AuthForm";
import { resolveSafeAuthNext } from "../../../lib/auth-next";

export const metadata: Metadata = {
  title: "Sign In",
  description: "Sign in to the AbbaComms Scholarly Portal (ASP) to manage AICIC 2027 drafts, AJIC manuscripts, and peer reviews.",
  openGraph: {
    title: "Sign In | AbbaComms Scholarly Portal (ASP)",
    description: "Access your researcher, reviewer, or editorial workspace on ASP.",
    url: "https://scholarly.abbacomms.com/auth/sign-in",
  },
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; programme?: string; message?: string }>;
}) {
  const params = await searchParams;
  return (
    <AuthForm
      mode="sign-in"
      nextPath={resolveSafeAuthNext(params.next, params.programme)}
      bannerMessage={params.message}
    />
  );
}
