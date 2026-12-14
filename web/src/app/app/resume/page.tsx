import type { Metadata } from "next";
import { Suspense } from "react";
import { ResumePlace } from "@/components/app/resume/ResumePlace";

export const metadata: Metadata = { title: "Resume" };

export default function Resume() {
  return (
    <Suspense>
      <ResumePlace />
    </Suspense>
  );
}
