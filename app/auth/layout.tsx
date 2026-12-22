import "./auth.css";
import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <main className="auth-shell"><div className="auth-brand"><Link href="/">AbbaComms <span>Scholarly Portal</span></Link></div>{children}</main>;
}
