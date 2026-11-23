"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/board", label: "Board" },
  { href: "/slip", label: "Slip builder" },
  { href: "/converter", label: "Odds converter" },
  { href: "/log", label: "Slip log" },
];

export function Sidebar({ count }: { count: number }) {
  const pathname = usePathname();
  return (
    <aside>
      <div className="brand">
        <i>BA</i>Betting Algo
      </div>
      {LINKS.map((link) => (
        <Link key={link.href} href={link.href} className={pathname === link.href ? "on" : ""}>
          {link.label}
          {link.href === "/log" ? <span>{count}</span> : null}
        </Link>
      ))}
      <div className="foot">For one person. Not betting advice, and no result is guaranteed. 18+</div>
    </aside>
  );
}
