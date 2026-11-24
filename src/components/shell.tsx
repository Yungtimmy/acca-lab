"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Icon, type IconName } from "./icon";

const TABS: Array<{ href: string; label: string; icon: IconName }> = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/board", label: "Board", icon: "board" },
  { href: "/build", label: "Build", icon: "build" },
  { href: "/slip", label: "Slip", icon: "slip" },
  { href: "/log", label: "Log", icon: "log" },
];

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="shell">
      <header className="top">
        <Wordmark />
      </header>
      <nav className="tabs" aria-label="Sections">
        <div className="side-brand">
          <Wordmark />
        </div>
        {TABS.map((tab) => {
          const on = tab.href === "/" ? pathname === "/" || pathname === "/converter" : pathname === tab.href;
          return (
            <Link key={tab.href} href={tab.href} className={on ? "on" : ""} aria-current={on ? "page" : undefined}>
              <Icon name={tab.icon} size={20} />
              {tab.label}
            </Link>
          );
        })}
        <p className="side-foot">For one person. Not betting advice, and no result is guaranteed. 18+</p>
      </nav>
      <main>{children}</main>
    </div>
  );
}

function Wordmark() {
  return (
    <div className="wm">
      <i>BA</i>Betting Algo
    </div>
  );
}
