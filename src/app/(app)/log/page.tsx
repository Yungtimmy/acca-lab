import { LogView } from "@/components/log-view";
import { loadSlips } from "@/lib/data/load";

export const dynamic = "force-dynamic";

export default async function LogPage() {
  const data = await loadSlips();
  return <LogView slips={data.slips} example={data.example} note={data.note} />;
}