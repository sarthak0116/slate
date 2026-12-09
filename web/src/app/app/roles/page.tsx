import type { Metadata } from "next";
import { NotBuilt } from "@/components/app/NotBuilt";

export const metadata: Metadata = { title: "Roles" };

export default function Roles() {
  return (
    <NotBuilt
      place="Roles"
      text="Slate can't match roles yet. This is where you will see sample jobs and job descriptions you paste, ranked by how well your resume fits, with each role's gaps and a roadmap to close them. It comes in the next release."
    />
  );
}
