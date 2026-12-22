import { AuthForm } from "../AuthForm";

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  const requested = params.next || "/account";
  const nextPath = requested.startsWith("/account/") && !requested.includes("..") && !requested.includes("\\") ? requested : "/account";
  return <AuthForm mode="sign-in" nextPath={nextPath} />;
}
