import type { Metadata } from "next";
import { Suspense } from "react";
import { Nav } from "@/components/Nav";
import { AuthCard } from "@/components/AuthCard";

export const metadata: Metadata = {
  title: "Sign in to Slate",
  description: "Sign in or create a Slate account to keep your resumes, drafts and interview practice.",
};

export default function SignIn() {
  return (
    <>
      <Nav home={false} />
      <main id="top" className="auth">
        <Suspense>
          <AuthCard />
        </Suspense>
      </main>
    </>
  );
}
