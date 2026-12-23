import type { Metadata } from "next";
import { HomePlace } from "@/components/app/home/HomePlace";

export const metadata: Metadata = { title: "Home" };

export default function Home() {
  return <HomePlace />;
}
