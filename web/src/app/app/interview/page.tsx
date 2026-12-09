import type { Metadata } from "next";
import { AccountOnly } from "@/components/app/AccountOnly";
import { NotBuilt } from "@/components/app/NotBuilt";

export const metadata: Metadata = { title: "Interview" };

export default function Interview() {
  return (
    <NotBuilt
      place="Interview"
      text="Slate can't run mock interviews yet. This is where you will practise for the role you are aiming at, look back at past sessions and see your weak spots. It comes in the next release."
    >
      <AccountOnly action="Mock interviews" />
    </NotBuilt>
  );
}
