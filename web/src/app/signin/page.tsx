import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/AuthCard";

export const metadata: Metadata = {
  title: "Sign in to Slate",
};

export default function SignIn() {
  return (
    <div className="auth">
      <header className="nav">
        <div className="wrap nav-inner">
          <Link href="/" className="wordmark" aria-label="Slate home">
            <span className="wordmark-tile" aria-hidden="true" />
            Slate
          </Link>
        </div>
      </header>
      <main className="auth-main">
        <AuthCard />
      </main>
    </div>
  );
}
