import type { Metadata, Viewport } from "next";
import { Funnel_Display, Funnel_Sans } from "next/font/google";
import "./theme.css";
import "./chalk.css";
import "./slate.css";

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

// Before the first paint: the theme (saved choice, else the system setting), and whether Slate has met whoever uses this
// browser (lib/welcome.ts).
const boot = `(function(){try{var t=localStorage.getItem('slate-theme');if(t!=='light'&&t!=='dark'){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}var d=document.documentElement;d.dataset.theme=t;d.dataset.tone=t;if(localStorage.getItem('slate-welcomed'))d.dataset.welcomed=''}catch(e){}})();`;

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
      </body>
    </html>
  );
}
