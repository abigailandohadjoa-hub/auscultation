"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { usePlatform } from "../../components/platform-layout";

export default function BrowsePage() {
  const { sections } = usePlatform();
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const visible = sections.filter(
    (section) =>
      !term ||
      `${section.label} ${section.description}`.toLowerCase().includes(term),
  );
  const groups = [...new Set(visible.map((section) => section.group))];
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
      {groups.map((group) => (
        <section className="browse-group" key={group}>
          <h2>{group}</h2>
          <div className="browse-grid">
            {visible
              .filter((section) => section.group === group)
              .map((section) => {
                const Icon = section.icon;
                return (
                  <Link
                    key={section.id}
                    href={`/${section.id}`}
                    className="browse-card"
                  >
                    <span
                      className={`browse-icon tint-${section.tint}`}
                      aria-hidden="true"
                    >
                      <Icon size={24} strokeWidth={2} />
                    </span>
                    <span className="browse-text">
                      <strong>{section.label}</strong>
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
