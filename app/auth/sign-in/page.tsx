import { AuthForm } from "../AuthForm";

function safeNext(requested?: string): string {
  if (!requested) return "/workspace/author";
  if (
    (requested.startsWith("/account") || requested.startsWith("/workspace")) &&
    !requested.includes("..") &&
    !requested.includes("\\") &&
    !requested.startsWith("//")
  ) {
    return requested;
  }
  return "/workspace/author";
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; message?: string }> }) {
  const params = await searchParams;
  return <AuthForm mode="sign-in" nextPath={safeNext(params.next)} bannerMessage={params.message} />;
}
