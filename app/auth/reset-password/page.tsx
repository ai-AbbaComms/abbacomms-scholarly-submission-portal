import type { Metadata } from "next";
import { AuthForm } from "../AuthForm";

export const metadata: Metadata = {
  title: "Choose a New Password",
  description: "Set a strong new password for your AbbaComms Scholarly Portal (ASP) researcher account.",
};

export default function ResetPasswordPage() {
  return <AuthForm mode="reset-password" />;
}
