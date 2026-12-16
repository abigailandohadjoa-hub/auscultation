"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Bell, PanelLeft } from "lucide-react";
import { usePathname } from "next/navigation";
import { ProfileHeader } from "./profile-sheet";
import { BackButton } from "./back-button";
import { useWorkspace } from "./workspace-context";
import { Sidebar } from "./sidebar";
import { TabBar } from "./tab-bar";
import { initials } from "../lib/model";
import { personName } from "../lib/identity";

export function AppShell({ children }: { children: ReactNode }) {
  const { area, workspace, snapshot, online, openModal, modalBusy } =
    useWorkspace();
  const identity =
    area === "organization"
      ? workspace.name
      : personName(snapshot.display_name);
  const [mobileNav, setMobileNav] = useState(false);
  const pathname = usePathname();
  // The desktop sidebar can be hidden; the choice is remembered.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    setCollapsed(localStorage.getItem("heartbeat-sidebar") === "hidden");
  }, []);
  const setSidebarHidden = (hidden: boolean) => {
    setCollapsed(hidden);
    localStorage.setItem("heartbeat-sidebar", hidden ? "hidden" : "shown");
  };
  const showNavigation = () => {
    if (window.matchMedia("(max-width: 850px)").matches) setMobileNav(true);
    else setSidebarHidden(false);
  };
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Tab")
        document.documentElement.dataset.input = "keyboard";
    };
    const pointer = () => {
      document.documentElement.dataset.input = "pointer";
    };
    window.addEventListener("keydown", keyboard);
    window.addEventListener("pointerdown", pointer);
    return () => {
      window.removeEventListener("keydown", keyboard);
      window.removeEventListener("pointerdown", pointer);
    };
  }, []);
  return (
    <div className={`application ${collapsed ? "sidebar-hidden" : ""}`}>
      <a className="skip-link" href="#workspace-content">
        Skip to main content
      </a>
      <Sidebar
        mobileNav={mobileNav}
        onClose={() => setMobileNav(false)}
        collapsed={collapsed}
        onCollapse={() => setSidebarHidden(true)}
      />
      {/* Always mounted so the scrim fades in step with the drawer. */}
      <button
        className={`mobile-overlay ${mobileNav ? "open" : ""}`}
        aria-label="Close navigation"
        aria-hidden={mobileNav ? undefined : true}
        tabIndex={mobileNav ? undefined : -1}
        onClick={() => setMobileNav(false)}
      />
      <div className="main-shell">
        {/* No bar: floating controls only. */}
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            aria-label="Show sidebar"
            onClick={showNavigation}
          >
            <PanelLeft size={20} />
          </button>
          <BackButton />
          <div className="topbar-actions">
            <button
              className="icon-button notification-button"
              disabled={modalBusy}
              aria-label="View workspace activity"
              onClick={() => openModal({ type: "activity" })}
            >
              <Bell size={20} />
            </button>
            <button
              type="button"
              className="avatar dark small profile-button"
              disabled={modalBusy}
              aria-label={`Open profile for ${identity}`}
              onClick={() => openModal({ type: "profile" })}
            >
              {initials(identity)}
            </button>
          </div>
        </header>

        {!online && (
          <div className="warning-banner">
            You’re offline. Reconnect before saving changes or recording audio.
          </div>
        )}
        <main tabIndex={-1} id="workspace-content" className="main-content">
          {pathname === "/" && <ProfileHeader />}
          {children}
        </main>
      </div>
      <TabBar />
    </div>
  );
}
