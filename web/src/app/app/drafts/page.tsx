import type { Metadata } from "next";
import { Suspense } from "react";
import { DraftsPlace } from "@/components/app/drafts/DraftsPlace";

export const metadata: Metadata = { title: "Drafts" };

export default function Drafts() {
  return (
    <Suspense>
      <DraftsPlace />
    </Suspense>
  );
}
