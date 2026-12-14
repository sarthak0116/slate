import type { Metadata } from "next";
import { RolesPlace } from "@/components/app/roles/RolesPlace";

export const metadata: Metadata = { title: "Roles" };

export default function Roles() {
  return <RolesPlace />;
}
