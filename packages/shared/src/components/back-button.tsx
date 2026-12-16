"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { useWorkspace } from "./workspace-context";

// The page one level up from the current one, and what to call it on the button.
// Overview and Browse are the two top-level tabs, so they have no back button.
// Sections open from Browse; detail pages open from their section; the profile
// pages (settings, help) open from the profile sheet, which sits on Overview.
export function parentOf(pathname: string): { href: string; label: string } | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0 || pathname === "/browse") return null;
  if (parts[0] === "settings" || parts[0] === "support")
    return { href: "/", label: "Overview" };
  if (parts.length === 1) return { href: "/browse", label: "Browse" };
  if (parts[0] === "examinations" && parts[2] === "report")
    return { href: `/examinations/${parts[1]}`, label: "Examination" };
  const sections: Record<string, string> = {
    patients: "Patients",
    examinations: "Examinations",
    referrals: "Referrals",
    recordings: "Recordings",
    team: "People",
  };
  return {
    href: `/${parts[0]}`,
    label: sections[parts[0]] ?? "Back",
  };
}

// Back button: a chevron and the name of the page you are going back to.
export function BackButton() {
  const pathname = usePathname();
  const { modalBusy, notify } = useWorkspace();
  const parent = parentOf(pathname);
  if (!parent) return null;
  return (
    <Link
      href={parent.href}
      className="back-button"
      aria-label={`Back to ${parent.label}`}
      onClick={(event) => {
        if (modalBusy) {
          event.preventDefault();
          notify("Wait for the current action to finish before leaving this page.");
        }
      }}
    >
      <ChevronLeft size={22} strokeWidth={2.2} aria-hidden="true" />
      <span>{parent.label}</span>
    </Link>
  );
}
