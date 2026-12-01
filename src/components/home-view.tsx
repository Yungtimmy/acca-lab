import Link from "next/link";
import { lagosHeading } from "@/lib/ui/present";

export function HomeView() {
  return (
    <div className="stack page">
      <section>
        <h1>{lagosHeading()}</h1>
        <p className="sub">Pick outcomes on Build. One leg per match, up to the odds you set.</p>
      </section>
      <Link className="btn" href="/build">
        Build a slip
      </Link>
      <p className="note">For one person. Not betting advice, and no result is guaranteed. 18+</p>
    </div>
  );
}
