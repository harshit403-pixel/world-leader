import type { Metadata } from "next";
import AdminPanel from "@/components/AdminPanel";
import { isLocal } from "@/lib/game";

export const metadata: Metadata = { title: "Game control", robots: { index: false } };
export const dynamic = "force-dynamic";
export default function Page() {
  return <AdminPanel local={isLocal} />;
}
