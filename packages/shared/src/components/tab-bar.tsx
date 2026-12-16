"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, LayoutGrid } from "lucide-react";
import { useWorkspace } from "./workspace-context";

// Phone navigation: two tabs. Overview is the summary;
// Browse holds every other section as cards. Settings and help are in the profile.
const tabs = [
  { href: "/", label: "Overview", icon: Heart },
  { href: "/browse", label: "Browse", icon: LayoutGrid },
] as const;

export function TabBar() {
  const { modalBusy, notify } = useWorkspace();
  const pathname = usePathname();
  // Every page other than the overview is reached through Browse, so Browse stays
  // selected while you are inside one of its sections. The profile pages are not.
  const isActive = (href: string) =>
    href === "/"
      ? pathname === "/"
      : !["/", "/settings", "/support"].includes(pathname);

  return (
    <nav className="tab-bar" aria-label="Main">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = isActive(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`tab-bar-item ${active ? "active" : ""}`}
            aria-current={active ? "page" : undefined}
            onClick={(event) => {
              if (modalBusy) {
                event.preventDefault();
                notify(
                  "Wait for the current action to finish before leaving this page.",
                );
              }
            }}
          >
            <Icon
              size={22}
              strokeWidth={active ? 2.2 : 1.8}
              // The Overview heart fills in when selected.
              fill={active && tab.href === "/" ? "currentColor" : "none"}
              aria-hidden="true"
            />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
