import type { Metadata } from "next";
import { AuthForm } from "../AuthForm";
import { resolveSafeAuthNext } from "../../../lib/auth-next";

export const metadata: Metadata = {
  title: "Password Recovery",
  description: "Request a single-use password reset link for your AbbaComms Scholarly Portal (ASP) account.",
};

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; programme?: string }>;
}) {
  const params = await searchParams;
  return (
    <AuthForm
      mode="forgot-password"
      nextPath={resolveSafeAuthNext(params.next, params.programme)}
    />
  );
}
