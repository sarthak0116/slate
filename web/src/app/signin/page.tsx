import type { Metadata } from "next";
import { Suspense } from "react";
import { TopBar } from "@/components/app/TopBar";
import { AuthCard } from "@/components/AuthCard";

export const metadata: Metadata = {
  title: "Sign in to Slate",
  description: "Sign in or create a Slate account to keep your resumes, drafts and interview practice.",
};

export default function SignIn() {
  return (
    <>
      <TopBar account={false} />
      <main id="place" tabIndex={-1} className="auth">
        <Suspense>
          <AuthCard />
        </Suspense>
      </main>
    </>
  );
}
