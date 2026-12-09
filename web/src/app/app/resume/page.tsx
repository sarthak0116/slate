import type { Metadata } from "next";
import { NotBuilt } from "@/components/app/NotBuilt";

export const metadata: Metadata = { title: "Resume" };

export default function Resume() {
  return (
    <NotBuilt
      place="Resume"
      outline="No resume yet"
      text="Slate can't read resumes yet. This is where you will upload a PDF or paste your resume, see each skill tied to the line it came from, review the skills and keep versions. It comes in the next release."
    />
  );
}
