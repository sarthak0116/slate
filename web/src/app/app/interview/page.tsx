import type { Metadata } from "next";
import { Suspense } from "react";
import { InterviewPlace } from "@/components/app/interview/InterviewPlace";

export const metadata: Metadata = { title: "Interview" };

export default function Interview() {
  return (
    <Suspense>
      <InterviewPlace />
    </Suspense>
  );
}
