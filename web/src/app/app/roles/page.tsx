import type { Metadata } from "next";
import { Suspense } from "react";
import { RolesPlace } from "@/components/app/roles/RolesPlace";

export const metadata: Metadata = { title: "Roles" };

export default function Roles() {
  return (
    <Suspense>
      <RolesPlace />
    </Suspense>
  );
}
