"use client";

import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "My Bag" },
  { href: "/pro", label: "Pro" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="flex h-full gap-6" aria-label="Main">
      {LINKS.map((l) => {
        const active = l.href === "/" ? path === "/" : path.startsWith(l.href);
        return (
          <a
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center border-b-2 text-[14px] font-semibold ${
              active ? "border-violet-500 text-ink" : "border-transparent text-paragraph hover:text-ink"
            }`}
          >
            {l.label}
          </a>
        );
      })}
    </nav>
  );
}
