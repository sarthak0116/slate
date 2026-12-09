import type { Metadata } from "next";
import { NotBuilt } from "@/components/app/NotBuilt";

export const metadata: Metadata = { title: "Drafts" };

export default function Drafts() {
  return (
    <NotBuilt
      place="Drafts"
      text="Slate can't write drafts yet. This is where your application drafts will live, with every claim checked against your resume before you approve and export one. It comes in the next release."
    />
  );
}
