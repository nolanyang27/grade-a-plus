import type { Metadata } from "next";
import { Empty } from "@/components/ui/empty";

export const metadata: Metadata = { title: "Terms" };

export default async function Terms() {
  return (
    <div className="page">
      <h1 className="text-28">Terms</h1>
      <div className="mt-8">
        <Empty>This page is being written.</Empty>
      </div>
    </div>
  );
}
