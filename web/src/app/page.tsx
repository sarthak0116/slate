import type { Viewport } from "next";
import { Aloud } from "@/components/landing/Aloud";
import { Approve } from "@/components/landing/Approve";
import { Close } from "@/components/landing/Close";
import { Faq } from "@/components/landing/Faq";
import { Rail } from "@/components/landing/Rail";
import { Story } from "@/components/landing/Story";
import { Wont } from "@/components/landing/Wont";
import "./landing.css";

/** On a phone the browser's own bar takes the colour of the rail under it. */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e9d6b8" },
    { media: "(prefers-color-scheme: dark)", color: "#bca27b" },
  ],
};

export default function Home() {
  return (
    <div className="lp">
      <Rail />
      <main id="top">
        <div>
          <Story />
          <Approve />
          <Aloud />
          <Wont />
          <Faq />
        </div>
      </main>
      <Close />
    </div>
  );
}
