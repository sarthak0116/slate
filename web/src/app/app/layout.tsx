import type { Metadata, Viewport } from "next";
import { MeGate, MeProvider } from "@/lib/me";
import { PinnedResumeProvider } from "@/lib/pinnedResume";
import { AccountMenu, AccountMenuProvider } from "@/components/app/AccountMenu";
import { ContextBar } from "@/components/app/ContextBar";
import { Places } from "@/components/app/Places";
import { TopBar } from "@/components/app/TopBar";
import { WelcomeGate } from "@/components/welcome/Gate";
import "../app.css";
import "../welcome.css";

export const metadata: Metadata = {
  title: { template: "%s · Slate", default: "Slate" },
};

/** On a phone the browser's own bar takes the colour of the rail under it. */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e9d6b8" },
    { media: "(prefers-color-scheme: dark)", color: "#bca27b" },
  ],
};

/** The app: the sand rail, and under it one slate and the papers it reads (DESIGN.md, App). New people are welcomed first. */
export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <MeProvider>
      <PinnedResumeProvider>
        <AccountMenuProvider>
          <WelcomeGate>
            <div className="sl">
              <TopBar account={<AccountMenu />}>
                <Places />
                <ContextBar />
              </TopBar>
              <main className="sl-main" id="place" tabIndex={-1}>
                <MeGate>{children}</MeGate>
              </main>
            </div>
          </WelcomeGate>
        </AccountMenuProvider>
      </PinnedResumeProvider>
    </MeProvider>
  );
}
