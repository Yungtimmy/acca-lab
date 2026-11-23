import { SlipView } from "@/components/slip-view";
import { loadBoard } from "@/lib/data/load";

export const dynamic = "force-dynamic";

export default async function SlipPage() {
  const data = await loadBoard();
  return <SlipView data={data} />;
}
