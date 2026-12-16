"use client";

import { useState } from "react";
import Link from "next/link";
import { Search, type LucideIcon } from "lucide-react";
import { useWorkspace } from "./workspace-context";
import { clinicianNavigation, organizationNavigation } from "./sidebar";
import { browseGroupsFor } from "./browse-sections";

// Browse: every section of the app as a card,
// grouped by what it is for. Each card opens that section's own page.
// Settings and Help & support live in the profile sheet, not here.

export function Browse() {
  const { area, membership, modalBusy, notify, workspace } = useWorkspace();
  const [query, setQuery] = useState("");

  const groups = browseGroupsFor(area, membership, workspace.kind);

  const navigation: readonly { id: string; label: string; icon: LucideIcon }[] =
    area === "organization" ? organizationNavigation : clinicianNavigation;

  // Search matches a section's name or what it is for.
  const term = query.trim().toLowerCase();
  const visible = groups
    .map((group) => ({
      ...group,
      cards: group.cards.filter((card) => {
        const item = navigation.find((entry) => entry.id === card.id);
        return (
          item &&
          (!term ||
            `${item.label} ${card.description}`.toLowerCase().includes(term))
        );
      }),
    }))
    .filter((group) => group.cards.length);

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Browse</h1>
        </div>
      </div>
      <label className="search-field browse-search">
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          aria-label="Search sections"
          placeholder="Search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {!visible.length && (
        <p className="browse-empty">No sections match “{query.trim()}”.</p>
      )}
      {visible.map((group) => (
        <section className="browse-group" key={group.title}>
          <h2>{group.title}</h2>
          <div className="browse-grid">
            {group.cards.map((card) => {
              const item = navigation.find((entry) => entry.id === card.id)!;
              const Icon = item.icon;
              return (
                <Link
                  key={card.id}
                  href={`/${card.id}`}
                  className="browse-card"
                  onClick={(event) => {
                    if (modalBusy) {
                      event.preventDefault();
                      notify(
                        "Wait for the current action to finish before leaving this page.",
                      );
                    }
                  }}
                >
                  <span
                    className={`browse-icon tint-${card.tint}`}
                    aria-hidden="true"
                  >
                    <Icon size={24} strokeWidth={2} />
                  </span>
                  <span className="browse-text">
                    <strong>{item.label}</strong>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
