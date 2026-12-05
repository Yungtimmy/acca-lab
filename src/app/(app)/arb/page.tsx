import type { Metadata } from "next";
import { ArbView } from "@/components/arb-view";
import "./arb.css";

export const metadata: Metadata = {
  title: "Arb",
};

export default function ArbPage() {
  return <ArbView />;
}
