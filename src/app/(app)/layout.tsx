import { Sidebar } from "@/components/sidebar";
import { countSlips } from "@/lib/data/load";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const count = await countSlips();
  return (
    <div className="app">
      <Sidebar count={count} />
      <main>{children}</main>
    </div>
  );
}
