import type { Metadata } from "next";
import { MeGate, MeProvider } from "@/lib/me";
import { PinnedResumeProvider } from "@/lib/pinnedResume";
import { AccountMenuProvider } from "@/components/app/AccountMenu";
import { ContextBar } from "@/components/app/ContextBar";
import { PlaceTransition } from "@/components/app/PlaceTransition";
import { TabBar } from "@/components/app/TabBar";
import { TopBar } from "@/components/app/TopBar";
import { KitScripts } from "@/components/KitScripts";
import { LightField } from "@/components/LightField";

export const metadata: Metadata = {
  title: { template: "%s · Slate", default: "Slate" },
};

/** The desk: the slim bar, the five places as tabs, then one surface holding the pinned context and the place. */
export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <MeProvider>
      <PinnedResumeProvider>
      <AccountMenuProvider>
        <div className="shell">
          <LightField page strength={0.7} />
          <TopBar />
          <TabBar />
          <main className="wrap desk">
            <ContextBar />
            <div className="desk__body" id="place" tabIndex={-1}>
              <MeGate>
                <PlaceTransition>{children}</PlaceTransition>
              </MeGate>
            </div>
          </main>
        </div>
        <KitScripts />
      </AccountMenuProvider>
      </PinnedResumeProvider>
    </MeProvider>
  );
}
