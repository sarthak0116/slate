import type { Metadata, Viewport } from "next";
import { Funnel_Display, Funnel_Sans } from "next/font/google";
import { KitScripts } from "@/components/KitScripts";
import "./theme.css";

const display = Funnel_Display({ variable: "--font-funnel-display", subsets: ["latin"] });
const text = Funnel_Sans({ variable: "--font-funnel-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Slate: placement prep app for students",
  description:
    "Upload your resume, see how you fit a role, get application drafts checked against what you wrote, and practise interviews.",
  openGraph: {
    type: "website",
    title: "Slate: placement prep app for students",
    description: "Resume-checked application drafts and mock interviews for students.",
  },
  twitter: { card: "summary_large_image" },
  other: { "site-kind": "software", "page-type": "software" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#c3d7e5" },
    { media: "(prefers-color-scheme: dark)", color: "#161c1a" },
  ],
};

// Theme before first paint: saved choice, else the system setting. The kit's entrance guard follows.
const boot = `(function(){try{var t=localStorage.getItem('slate-theme');if(t!=='light'&&t!=='dark'){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}var d=document.documentElement;d.dataset.theme=t;d.dataset.tone=t}catch(e){}})();document.documentElement.classList.add('m-enter');setTimeout(function(){document.documentElement.classList.add('m-enter-done')},700);`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-type="software"
      data-radius="round"
      data-ground="sand"
      data-buttons="solid"
      data-motion=""
      className={`${display.variable} ${text.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* taste-skill kit, linked as plain files in the order the kit requires (system, cards, motion, layout). */}
        {/* eslint-disable @next/next/no-css-tags */}
        <link rel="stylesheet" href="/assets/system.css" />
        <link rel="stylesheet" href="/assets/ui/cards.css" />
        <link rel="stylesheet" href="/assets/motion/motion.css" />
        <link rel="stylesheet" href="/assets/layout/layout.css" />
        {/* eslint-enable @next/next/no-css-tags */}
        <script dangerouslySetInnerHTML={{ __html: boot }} />
      </head>
      <body>
        {children}
        {/* taste-skill kit behaviour (nav sheet, hero entrance, hover layer). It edits the DOM, so it starts after hydration. */}
        <KitScripts />
      </body>
    </html>
  );
}
