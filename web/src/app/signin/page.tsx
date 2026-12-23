import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { TopBar } from "@/components/app/TopBar";
import { AuthCard } from "@/components/AuthCard";
import "../app.css";

export const metadata: Metadata = {
  title: "Sign in to Slate",
  description: "Sign in or create a Slate account to keep your resumes, drafts and interview practice.",
};

/** On a phone the browser's own bar takes the colour of the rail under it. */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e9d6b8" },
    { media: "(prefers-color-scheme: dark)", color: "#bca27b" },
  ],
};

export default function SignIn() {
  return (
    <div className="sl">
      <TopBar account={false} />
      <main id="place" tabIndex={-1} className="sl-main">
        <div>
          <Suspense>
            <AuthCard />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
