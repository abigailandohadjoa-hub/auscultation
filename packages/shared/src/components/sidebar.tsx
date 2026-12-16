"use client";
import Link from "next/link";
import { browseGroups, browseGroupsFor } from "./browse-sections";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  ChevronDown,
  HeartPulse,
  Heart,
  Users,
  Stethoscope,
  AudioLines,
  Mail,
  ShieldCheck,
  Send,
  RefreshCw,
  ScrollText,
  BarChart3,
  Layers3,
  X,
  Plus,
  PanelLeftClose,
  LayoutGrid,
  Mic,
  KeyRound,
  type LucideIcon,
} from "lucide-react";
import { useWorkspace } from "./workspace-context";
import { applicationUrl } from "../lib/app-links";

export const clinicianNavigation = [
  { id: "overview", label: "Overview", icon: Heart },
  { id: "patients", label: "Patients", icon: Users },
  { id: "examinations", label: "Examinations", icon: Stethoscope },
  { id: "recordings", label: "Recordings", icon: AudioLines },
  { id: "referrals", label: "Referrals", icon: Send },
  { id: "access", label: "Patient access", icon: KeyRound },
  { id: "sync", label: "Saved uploads", icon: RefreshCw },
  { id: "devices", label: "Audio input", icon: Mic },
  { id: "department", label: "My department", icon: Building2 },
] as const;

export const organizationNavigation = [
  { id: "overview", label: "Overview", icon: Heart },
  { id: "team", label: "People & roles", icon: Users },
  { id: "invitations", label: "Invitations", icon: Mail },
  { id: "departments", label: "Departments", icon: Layers3 },
  { id: "access", label: "Access requests", icon: KeyRound },
  { id: "policies", label: "Organization policies", icon: ShieldCheck },
  { id: "analytics", label: "Clinical activity", icon: BarChart3 },
  { id: "activity", label: "Activity & access", icon: ScrollText },
  { id: "devices", label: "Devices", icon: Stethoscope },
] as const;

type NavigationItem = { id: string; label: string; icon: LucideIcon };

export function Sidebar({
  mobileNav,
  onClose,
  collapsed = false,
  onCollapse,
}: {
  mobileNav: boolean;
  onClose: () => void;
  collapsed?: boolean;
  onCollapse?: () => void;
}) {
  const {
    workspace,
    snapshot,
    membership,
    exams,
    activeInvitations,
    switchWorkspace,
    openModal: setModal,
    area,
    modalBusy,
    notify,
  } = useWorkspace();
  const [narrow, setNarrow] = useState(false);
  const element = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const query = window.matchMedia("(max-width: 850px)");
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!mobileNav || !narrow) return;
    const previous = document.activeElement as HTMLElement | null;
    const shell = document.querySelector<HTMLElement>(".main-shell");
    const overflow = document.body.style.overflow;
    if (shell) shell.inert = true;
    document.body.style.overflow = "hidden";
    const targets = () =>
      Array.from(
        element.current?.querySelectorAll<HTMLElement>(
          "a[href], button:not(:disabled), select:not(:disabled)",
        ) || [],
      );
    targets()[0]?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
      }
      if (event.key !== "Tab") return;
      const items = targets();
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", keyboard);
    return () => {
      document.removeEventListener("keydown", keyboard);
      if (shell) shell.inert = false;
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [mobileNav, narrow]);
  const pathname = usePathname();
  const router = useRouter();
  const [browseOpen, setBrowseOpen] = useState(true);
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  const isOrganization = area === "organization";
  const navigation: readonly NavigationItem[] = isOrganization
    ? organizationNavigation
    : clinicianNavigation;
  const guard = (event: MouseEvent) => {
    if (modalBusy) {
      event.preventDefault();
      notify("Wait for the current action to finish before leaving this page.");
      return;
    }
    onClose();
  };
  const tints = Object.fromEntries(
    browseGroups[area].flatMap((group) =>
      group.cards.map((card) => [card.id, card.tint]),
    ),
  ) as Record<string, string>;
  const drafts = exams.filter((exam) => exam.status === "Draft").length;
  const navLink = (item: NavigationItem) => {
    const active =
      item.id === "overview"
        ? pathname === "/"
        : pathname.startsWith("/" + item.id);
    return (
      <Link
        key={item.id}
        className={`nav-item ${active ? "active" : ""}`}
        aria-current={active ? "page" : undefined}
        href={item.id === "overview" ? "/" : "/" + item.id}
        onClick={guard}
      >
        <item.icon
          size={19}
          strokeWidth={1.8}
          className={tints[item.id] ? `tint-${tints[item.id]}` : undefined}
        />
        {item.label}
        {item.id === "examinations" && drafts > 0 && (
          <span className="nav-count">{drafts}</span>
        )}
        {item.id === "invitations" && activeInvitations.length > 0 && (
          <span className="nav-count">{activeInvitations.length}</span>
        )}
      </Link>
    );
  };
  return (
    <aside
      ref={element}
      className={`sidebar ${mobileNav ? "open" : ""}`}
      inert={narrow ? !mobileNav : collapsed}
      aria-hidden={(narrow ? !mobileNav : collapsed) ? true : undefined}
      role={narrow && mobileNav ? "dialog" : undefined}
      aria-modal={narrow && mobileNav ? true : undefined}
      aria-label={narrow && mobileNav ? "Workspace navigation" : undefined}
    >
      {narrow && mobileNav && (
        <button
          className="icon-button sidebar-close"
          aria-label="Close workspace navigation"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      )}
      {!narrow && onCollapse && (
        <button
          className="icon-button sidebar-close sidebar-toggle"
          aria-label="Hide sidebar"
          aria-expanded={!collapsed}
          onClick={onCollapse}
        >
          <PanelLeftClose size={20} />
        </button>
      )}
      <Link
        href="/"
        className="brand"
        onClick={(event) => {
          if (modalBusy) {
            event.preventDefault();
            notify(
              "Wait for the current action to finish before leaving this page.",
            );
            return;
          }
          onClose();
        }}
      >
        <div className="brand-mark">
          <HeartPulse size={25} strokeWidth={1.8} />
        </div>
        <div>
          HeartBeat<span>HEART & LUNG CARE</span>
        </div>
      </Link>
      {/* Only people in more than one workspace need a switcher. */}
      {snapshot.organizations.length > 1 && (
        <div className="workspace-picker">
          <div className="workspace-icon">
            <Building2 size={19} />
          </div>
          <div>
            <span>{isOrganization ? "ORGANIZATION" : "WORKSPACE"}</span>
            <select
              disabled={modalBusy}
              aria-label={
                isOrganization ? "Switch organization" : "Switch workspace"
              }
              title={workspace.name}
              value={workspace.id}
              onChange={(event) => {
                switchWorkspace(event.target.value);
                router.push("/");
                onClose();
              }}
            >
              {snapshot.organizations.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          <ChevronDown size={14} />
        </div>
      )}
      {!isOrganization &&
        workspace.kind === "independent" &&
        membership?.role === "owner" && (
          <button
            className="text-button register-workspace"
            disabled={modalBusy}
            onClick={() => {
              onClose();
              setModal({ type: "register-workspace" });
            }}
          >
            <Plus size={14} />
            Add a practice
          </button>
        )}
      {/* Overview, Browse, then every Browse group. */}
      <nav aria-label="Main navigation">
        {navLink(navigation.find((item) => item.id === "overview")!)}
        <div className="nav-row">
          <Link
            className={`nav-item ${pathname === "/browse" ? "active" : ""}`}
            aria-current={pathname === "/browse" ? "page" : undefined}
            href="/browse"
            onClick={guard}
          >
            <LayoutGrid size={19} strokeWidth={1.6} />
            Browse
          </Link>
          <button
            type="button"
            className="nav-disclosure"
            aria-label={browseOpen ? "Collapse Browse" : "Expand Browse"}
            aria-expanded={browseOpen}
            onClick={() => setBrowseOpen(!browseOpen)}
          >
            <ChevronDown size={16} />
          </button>
        </div>
        {browseOpen &&
          browseGroupsFor(area, membership, workspace.kind).map((group) => {
            const open = !closedGroups.includes(group.title);
            return (
              <div className="nav-group" key={group.title}>
                <button
                  type="button"
                  className="nav-group-title"
                  aria-expanded={open}
                  onClick={() =>
                    setClosedGroups(
                      open
                        ? [...closedGroups, group.title]
                        : closedGroups.filter((title) => title !== group.title),
                    )
                  }
                >
                  {group.title}
                  <ChevronDown size={16} />
                </button>
                {open &&
                  group.cards.map((card) => {
                    const item = navigation.find(
                      (entry) => entry.id === card.id,
                    );
                    return item ? navLink(item) : null;
                  })}
              </div>
            );
          })}
      </nav>
      <div className="sidebar-bottom">
        {membership?.role === "owner" && workspace.kind === "independent" && (
          <a
            className="nav-item"
            href={
              (area === "clinician"
                ? process.env.NEXT_PUBLIC_ORGANIZATION_URL
                : process.env.NEXT_PUBLIC_CLINICIAN_URL) || "#"
            }
            onClick={(event) => {
              if (modalBusy) {
                event.preventDefault();
                return;
              }
              try {
                applicationUrl(
                  area === "clinician" ? "organization" : "clinician",
                );
              } catch {
                event.preventDefault();
                notify("This app is unavailable right now. Try again later.");
              }
            }}
          >
            <Building2 size={19} />
            {area === "clinician" ? "Organization app" : "Clinician app"}
          </a>
        )}
      </div>
    </aside>
  );
}
