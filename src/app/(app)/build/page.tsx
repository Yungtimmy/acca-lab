import { BuildView } from "@/components/build-view";
import { loadBoard } from "@/lib/data/load";

export const dynamic = "force-dynamic";

export default async function BuildPage() {
  const data = await loadBoard();
  return <BuildView data={data} />;
}
