"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const BANNER = [
  "█████ █████ █████ ████  █████ █   █ █████ ████ ",
  "█     █     █   █ █   █ █     █   █ █     █   █",
  "█████ ████  █████ ████  █     █████ ████  ████ ",
  "    █ █     █   █ █  █  █     █   █ █     █  █ ",
  "█████ █████ █   █ █   █ █████ █   █ █████ █   █",
].join("\n");

const NAV = [
  { href: "/", label: "recherche" },
  { href: "/fichier", label: "fichier / image" },
  { href: "/history", label: "historique" },
  { href: "/sources", label: "sources" },
  { href: "/about", label: "à propos" },
];

export default function SiteHeader({ tagline }) {
  const pathname = usePathname();
  return (
    <header className="site-header">
      <Link href="/" className="banner-link">
        <pre className="ascii-banner">{BANNER}</pre>
      </Link>
      {tagline ? <p className="tagline">{tagline}</p> : null}
      <nav className="site-nav">
        {NAV.map((n) => {
          const active =
            n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              className={`nav-link ${active ? "active" : ""}`}
            >
              {n.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
