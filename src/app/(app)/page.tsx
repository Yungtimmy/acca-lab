import { HomeView } from "@/components/home-view";
import { loadBoard, loadSlips } from "@/lib/data/load";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [board, log] = await Promise.all([loadBoard(), loadSlips()]);
  return <HomeView board={board} slips={log.slips} note={log.note} />;
}
