"use client";

import { Plus } from "lucide-react";
import type { ReactNode } from "react";
import { useWorkspace } from "./workspace-context";

export function PageHeading({
  title,
  description,
  action = "new-exam",
  children,
}: {
  title: string;
  description: string;
  action?: "new-exam" | "patient" | "invite" | "none";
  children?: ReactNode;
}) {
  const { area, workspace, canAdmin, canPractice, openModal } =
    useWorkspace();
  const permitted =
    workspace.status === "active" &&
    (action === "invite" ? canAdmin : canPractice);
  const label =
    action === "patient"
      ? "Add patient"
      : action === "invite"
        ? "Invite team member"
        : "New examination";
  return (
    <div className="page-heading">
      <div>
        <p className="eyebrow">
          {/* The profile header above the overview already names the account. */}
          {area === "organization" ? "Organization" : "Heart & lung care"}
        </p>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children}
      {action !== "none" && permitted && (
        <button
          className="button primary"
          onClick={() => openModal({ type: action })}
        >
          <Plus size={17} />
          {label}
        </button>
      )}
    </div>
  );
}
