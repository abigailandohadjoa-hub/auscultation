"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  ChevronRight,
  LifeBuoy,
  RefreshCw,
  Settings2,
  X,
} from "lucide-react";
import { useWorkspace } from "./workspace-context";
import { initials } from "../lib/model";
import { isOrganizationAccount, personName } from "../lib/identity";
import { applicationUrl } from "../lib/app-links";
import { supabase } from "../lib/supabase";

// Account sheet opened from the top-right avatar: large avatar and name, then
// grouped rows. A bottom sheet on phones,
// a centred form sheet on larger screens.
export function ProfileSheet({ onClose }: { onClose: () => void }) {
  const {
    area,
    workspace,
    snapshot,
    membership,
    online,
    reload,
    notify,
    modalBusy,
  } = useWorkspace();
  const router = useRouter();
  const element = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [refreshing, setRefreshing] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null);

  useEffect(() => {
    const dialog = element.current;
    const previous = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = "";
      previous?.focus();
    };
  }, []);

  const name = isOrganizationAccount(membership, workspace)
    ? workspace.name
    : personName(snapshot.display_name);
  const role =
    membership?.role === "owner"
      ? workspace.kind === "hospital"
        ? "Organization account"
        : "Practice owner"
      : membership?.role === "admin"
        ? "Administrator"
        : membership?.role === "clinician"
          ? "Clinician"
          : "Member";
  const otherArea = area === "clinician" ? "organization" : "clinician";
  const otherAppLabel = area === "clinician" ? "Organization app" : "Clinician app";

  const go = (href: string) => {
    onClose();
    router.push(href);
  };
  const refresh = async () => {
    setRefreshing(true);
    try {
      await reload();
      setRefreshedAt(new Date());
    } finally {
      setRefreshing(false);
    }
  };
  const signOut = async () => {
    const result = await supabase?.auth.signOut();
    if (result?.error)
      notify("Couldn’t sign out. Check your connection and try again.");
  };

  return (
    <dialog
      ref={element}
      className="dialog profile-sheet"
      aria-labelledby="profile-name"
      onCancel={(event) => {
        event.preventDefault();
        if (!modalBusy) close.current();
      }}
      onClick={(event) => {
        if (event.target === element.current && !modalBusy) close.current();
      }}
    >
      <div className="profile-sheet-inner">
        <button
          type="button"
          className="icon-button profile-sheet-close"
          aria-label="Close profile"
          onClick={onClose}
        >
          <X size={20} />
        </button>

        <header className="profile-sheet-header">
          <div className="profile-avatar" aria-hidden="true">
            {initials(name)}
          </div>
          <h2 id="profile-name">{name}</h2>
          <p>
            <span className={online ? "" : "warning-text"}>
              {online ? "Online" : "Offline"}
              {refreshedAt &&
                ` · Updated ${refreshedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`}
            </span>
            {online && (
              <>
                {" · "}
                <button
                  type="button"
                  className="profile-inline-action"
                  onClick={refresh}
                  disabled={refreshing}
                >
                  {refreshing ? "Refreshing…" : "Refresh now"}
                </button>
              </>
            )}
          </p>
        </header>

        <Group>
          <Row label="Email" value={membership?.email || "—"} />
          <Row label="Role" value={role} />
          {!isOrganizationAccount(membership, workspace) && (
            <Row label="Workspace" value={workspace.name} />
          )}
        </Group>

        <Group title="Account">
          <Row
            icon={<Settings2 size={19} />}
            label="Profile & preferences"
            onClick={() => go("/settings")}
          />
          <Row
            icon={<LifeBuoy size={19} />}
            label="Help & support"
            onClick={() => go("/support")}
          />
          {membership?.role === "owner" && workspace.kind === "independent" && (
            <Row
              icon={<Building2 size={19} />}
              label={otherAppLabel}
              onClick={() => {
                try {
                  window.location.href = applicationUrl(otherArea);
                } catch {
                  notify("This app is unavailable right now. Try again later.");
                }
              }}
            />
          )}
          <Row
            icon={<RefreshCw size={19} />}
            label="Refresh workspace"
            onClick={refresh}
            disabled={!online || refreshing}
          />
        </Group>

        {supabase && (
          <Group>
            <button
              type="button"
              className="profile-row profile-row-destructive"
              onClick={signOut}
              disabled={modalBusy}
            >
              Sign out
            </button>
          </Group>
        )}
        <p className="profile-sheet-note">
          Each app keeps its own sign-in. Signing out here signs you out of this
          app only.
        </p>
      </div>
    </dialog>
  );
}

function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="profile-group">
      {title && <h3>{title}</h3>}
      <div className="profile-group-rows">{children}</div>
    </section>
  );
}

function Row({
  label,
  value,
  icon,
  onClick,
  disabled,
}: {
  label: string;
  value?: string;
  icon?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const content = (
    <>
      {icon && <span className="profile-row-icon">{icon}</span>}
      <span className="profile-row-label">{label}</span>
      {value && <span className="profile-row-value">{value}</span>}
      {onClick && <ChevronRight size={18} className="profile-row-chevron" aria-hidden="true" />}
    </>
  );
  return onClick ? (
    <button type="button" className="profile-row" onClick={onClick} disabled={disabled}>
      {content}
    </button>
  ) : (
    <div className="profile-row">{content}</div>
  );
}

// Large-screen profile header for the overview: big avatar, name, a Profile link that opens the sheet, and the connection status.
export function ProfileHeader() {
  const { snapshot, workspace, membership, online, openModal, modalBusy } =
    useWorkspace();
  // An organization account is the organization itself, so it goes by the organization's name.
  const name = isOrganizationAccount(membership, workspace)
    ? workspace.name
    : personName(snapshot.display_name);
  return (
    <section className="profile-header" aria-label="Your profile">
      <button
        type="button"
        className="profile-avatar profile-avatar-large"
        aria-label={`Open profile for ${name}`}
        disabled={modalBusy}
        onClick={() => openModal({ type: "profile" })}
      >
        {initials(name)}
      </button>
      <div>
        <h2>{name}</h2>
        <button
          type="button"
          className="profile-header-link"
          disabled={modalBusy}
          onClick={() => openModal({ type: "profile" })}
        >
          Profile
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <p className={online ? "" : "warning-text"}>
          {online ? "Online" : "Offline · Reconnect before saving changes"}
        </p>
      </div>
    </section>
  );
}
