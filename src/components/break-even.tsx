import type { Decimal } from "@/lib/math/decimal";
import { formatPct } from "@/lib/math/format";
import { breakEvenTone } from "@/lib/ui/present";

export function BreakEven({
  model,
  breakEven,
  paper = false,
}: {
  model: Decimal | null;
  breakEven: Decimal | null;
  paper?: boolean;
}) {
  const tone = breakEvenTone(model, breakEven);
  if (!model || !breakEven || tone === "none") return null;
  const width = Math.min(100, Math.max(0, Number(model.mul(100).toFixed(1))));
  const mark = Math.min(100, Math.max(0, Number(breakEven.mul(100).toFixed(1))));
  const fill = paper ? (tone === "pos" ? "#2e6a47" : "#a8402c") : tone === "pos" ? "var(--pos)" : "var(--neg)";
  return (
    <div>
      <div className="be" aria-hidden="true">
        <div className="f" style={{ width: `${width}%`, background: fill }} />
        <div className="m" style={{ left: `${mark}%` }} />
      </div>
      <div className="bel">
        <span>Model hit rate {formatPct(model, 1)}</span>
        <span>Break-even {formatPct(breakEven, 1)}</span>
      </div>
    </div>
  );
}
