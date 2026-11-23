import { BoardView } from "@/components/board-view";
import { loadBoard } from "@/lib/data/load";

export const dynamic = "force-dynamic";

export default async function BoardPage() {
  const data = await loadBoard();
  return <BoardView data={data} />;
}
