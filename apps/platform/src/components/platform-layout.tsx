"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Building2,
  Check,
  ChevronLeft,
  CircleAlert,
  HeartPulse,
  LayoutGrid,
  LifeBuoy,
  LoaderCircle,
  LogOut,
  PanelLeft,
  PanelLeftClose,
  Rocket,
  ScrollText,
  ShieldCheck,
  X,
  type LucideIcon,
} from "lucide-react";
import { supabase, configurationError } from "@heartbeat/shared/lib/supabase";
import { errorMessage } from "@heartbeat/shared/lib/errors";
import { initials } from "@heartbeat/shared/lib/model";
import { AuthFrame } from "@heartbeat/shared/components/forms/auth-frame";
import { PasswordField } from "@heartbeat/shared/components/forms/password-field";
import { SubmitButton } from "@heartbeat/shared/components/forms/submit-button";
import {
  ChooseNewPassword,
  RequestPasswordReset,
} from "@heartbeat/shared/components/forms/password-recovery";
import { FieldError } from "@heartbeat/shared/components/field-error";
import {
  hasRole,
  loadAccess,
  type PlatformAccess,
  type PlatformRole,
} from "../lib/platform";

// The platform team's app. Platform staff are not members of any organization and
// never see clinical records; the database checks each person's platform role on
// every call. Anyone else who signs in sees a "no access" screen.

export type PlatformSection = {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
  tint: string;
  roles: PlatformRole[];
  group: string;
};

const everyone: PlatformRole[] = [
  "reviewer",
  "support",
  "infrastructure",
  "analysis_governance",
];

export const platformSections: PlatformSection[] = [
  {
    id: "organizations",
    label: "Organizations",
    description: "Every registered organization, its review and status.",
    icon: Building2,
    tint: "blue",
    roles: everyone,
    group: "Customers",
  },
  {
    id: "support",
    label: "Escalated support",
    description: "Tickets organizations have handed to the platform team.",
    icon: LifeBuoy,
    tint: "coral",
    roles: ["support", "infrastructure", "analysis_governance"],
    group: "Customers",
  },
  {
    id: "reliability",
    label: "Reliability",
    description: "Stalled uploads, email failures and service activity.",
    icon: Activity,
    tint: "green",
    roles: everyone,
    group: "Operations",
  },
  {
    id: "incidents",
    label: "Incidents",
    description: "Service problems and the notices users see.",
    icon: CircleAlert,
    tint: "amber",
    roles: everyone,
    group: "Operations",
  },
  {
    id: "releases",
    label: "Releases",
    description: "Planned, approved and released versions, with rollback plans.",
    icon: Rocket,
    tint: "indigo",
    roles: everyone,
    group: "Operations",
  },
  {
    id: "staff",
    label: "Platform team",
    description: "Who is on the platform team and what each person can do.",
    icon: ShieldCheck,
    tint: "teal",
    roles: ["platform_admin"],
    group: "Governance",
  },
  {
    id: "audit",
    label: "Audit log",
    description: "Every action taken by the platform team.",
    icon: ScrollText,
    tint: "plum",
    roles: ["platform_admin"],
    group: "Governance",
  },
];

interface PlatformContextValue {
  access: PlatformAccess;
  sections: PlatformSection[];
  /** Changes whenever data may have changed; pages reload when it does. */
  version: number;
  refresh: () => void;
  notify: (message: string) => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export function usePlatform() {
  const value = useContext(PlatformContext);
  if (!value) throw new Error("This page must be inside the platform layout.");
  return value;
}

/** Loads data for a page and reloads it whenever the platform data refreshes. */
export function usePlatformData<T>(
  loader: () => Promise<T>,
  dependencies: unknown[] = [],
) {
  const { version } = usePlatform();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  useEffect(() => {
    let current = true;
    loaderRef
      .current()
      .then((result) => {
        if (!current) return;
        setData(result);
        setError("");
      })
      .catch((failure) => {
        if (current)
          setError(errorMessage(failure, "This information could not be loaded."));
      });
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, ...dependencies]);
  return { data, error };
}

export function PlatformLayout({ children }: { children: ReactNode }) {
  const [state, setState] = useState<
    "loading" | "signed-out" | "no-access" | "ready" | "recovering"
  >("loading");
  const [access, setAccess] = useState<PlatformAccess | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  busyRef.current = busy;

  const check = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      setAccess(null);
      setState("signed-out");
      return;
    }
    try {
      const result = await loadAccess();
      setAccess(result);
      setState(result ? "ready" : "no-access");
      setError("");
    } catch (failure) {
      setError(errorMessage(failure, "Platform access could not be checked."));
      setState("no-access");
    }
  }, []);

  useEffect(() => {
    if (configurationError()) return;
    if (new URL(window.location.href).searchParams.get("recovery") === "1")
      setState("recovering");
    else void check();
    const subscription = supabase?.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setState("recovering");
      if (event === "SIGNED_OUT") {
        setAccess(null);
        setState("signed-out");
      }
    });
    // Keep queues current while the app is open.
    const refresh = () => {
      if (document.visibilityState === "visible" && !busyRef.current)
        setVersion((value) => value + 1);
    };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      subscription?.data.subscription.unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [check]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (configurationError())
    return (
      <AuthFrame
        title="The platform app is not configured"
        description={configurationError()!}
        eyebrow="Platform management"
      >
        <span />
      </AuthFrame>
    );
  if (state === "loading")
    return (
      <div className="loading-screen" role="status" aria-busy="true">
        <div className="brand-mark">
          <HeartPulse size={24} />
        </div>
        <LoaderCircle className="spin" size={22} />
        <p>Checking platform access…</p>
      </div>
    );
  if (state === "recovering")
    return (
      <ChooseNewPassword
        onComplete={async () => {
          window.history.replaceState(null, "", window.location.pathname);
          setState("loading");
          await check();
        }}
      />
    );
  if (state === "signed-out") return <PlatformSignIn onSignedIn={check} />;
  if (state === "no-access" || !access)
    return (
      <AuthFrame
        title="This account is not on the platform team"
        description={
          error ||
          "Platform management is for the HeartBeat team only. Hospital and clinic staff use the organization and clinician apps."
        }
        eyebrow="Platform management"
      >
        <div className="feedback-actions">
          <button
            className="button secondary"
            onClick={() => void supabase?.auth.signOut()}
          >
            Sign out
          </button>
        </div>
      </AuthFrame>
    );

  const sections = platformSections.filter((section) =>
    hasRole(access, ...section.roles),
  );
  return (
    <PlatformContext.Provider
      value={{
        access,
        sections,
        version,
        refresh: () => setVersion((value) => value + 1),
        notify: setToast,
        busy,
        setBusy,
      }}
    >
      <PlatformShell>{children}</PlatformShell>
      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
          {toast}
          <button
            className="icon-button"
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </PlatformContext.Provider>
  );
}

function PlatformSignIn({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recover, setRecover] = useState(false);
  if (recover) return <RequestPasswordReset onBack={() => setRecover(false)} />;
  return (
    <AuthFrame
      title="Platform management"
      description="Sign in with your HeartBeat platform team account."
      eyebrow="HeartBeat platform team"
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          const data = new FormData(event.currentTarget);
          try {
            const { error: failure } = await supabase!.auth.signInWithPassword({
              email: String(data.get("email")).trim().toLowerCase(),
              password: String(data.get("password")),
            });
            if (failure) throw failure;
            await onSignedIn();
          } catch (failure) {
            setError(errorMessage(failure, "Unable to sign in."));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="form-fields">
          <label>
            Email
            <input
              type="email"
              name="email"
              required
              autoComplete="email"
              disabled={busy}
            />
          </label>
          <PasswordField
            minLength={1}
            autoComplete="current-password"
            disabled={busy}
          />
          <div className="auth-options">
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => setRecover(true)}
            >
              Forgot password?
            </button>
          </div>
          <FieldError message={error} />
          <SubmitButton busy={busy} label="Sign in" busyLabel="Signing in…" />
        </div>
      </form>
    </AuthFrame>
  );
}

function parentOf(pathname: string, sections: PlatformSection[]) {
  const parts = pathname.split("/").filter(Boolean);
  if (!parts.length || pathname === "/browse") return null;
  if (parts.length === 1) return { href: "/browse", label: "Browse" };
  const section = sections.find((item) => item.id === parts[0]);
  return { href: `/${parts[0]}`, label: section?.label ?? "Back" };
}

function PlatformShell({ children }: { children: ReactNode }) {
  const { access, sections, busy, notify } = usePlatform();
  const pathname = usePathname();
  const [mobileNav, setMobileNav] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    setCollapsed(localStorage.getItem("heartbeat-platform-sidebar") === "hidden");
  }, []);
  useEffect(() => setMobileNav(false), [pathname]);
  const setHidden = (hidden: boolean) => {
    setCollapsed(hidden);
    localStorage.setItem("heartbeat-platform-sidebar", hidden ? "hidden" : "shown");
  };
  const guard = (event: React.MouseEvent) => {
    if (busy) {
      event.preventDefault();
      notify("Wait for the current action to finish before leaving this page.");
    }
  };
  const parent = parentOf(pathname, sections);
  const groups = [...new Set(sections.map((section) => section.group))];
  const link = (href: string, label: string, Icon: LucideIcon, tint?: string) => {
    const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
    return (
      <Link
        key={href}
        href={href}
        className={`nav-item ${active ? "active" : ""}`}
        aria-current={active ? "page" : undefined}
        onClick={guard}
      >
        <Icon
          size={19}
          strokeWidth={1.8}
          className={tint ? `tint-${tint}` : undefined}
        />
        {label}
      </Link>
    );
  };
  return (
    <div className={`application platform-app ${collapsed ? "sidebar-hidden" : ""}`}>
      <a className="skip-link" href="#platform-content">
        Skip to main content
      </a>
      <aside
        className={`sidebar ${mobileNav ? "open" : ""}`}
        aria-label="Platform navigation"
      >
        {mobileNav ? (
          <button
            className="icon-button sidebar-close"
            aria-label="Close navigation"
            onClick={() => setMobileNav(false)}
          >
            <X size={20} />
          </button>
        ) : (
          <button
            className="icon-button sidebar-close sidebar-toggle"
            aria-label="Hide sidebar"
            onClick={() => setHidden(true)}
          >
            <PanelLeftClose size={20} />
          </button>
        )}
        <Link href="/" className="brand" onClick={guard}>
          <div className="brand-mark">
            <HeartPulse size={25} strokeWidth={1.8} />
          </div>
          <div>
            HeartBeat<span>PLATFORM TEAM</span>
          </div>
        </Link>
        <nav aria-label="Main navigation">
          {link("/", "Overview", HeartPulse)}
          {link("/browse", "Browse", LayoutGrid)}
          {groups.map((group) => (
            <div className="nav-group" key={group}>
              <p className="nav-group-title">{group}</p>
              {sections
                .filter((section) => section.group === group)
                .map((section) =>
                  link(`/${section.id}`, section.label, section.icon, section.tint),
                )}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button
            className="nav-item"
            disabled={busy}
            onClick={() => void supabase?.auth.signOut()}
          >
            <LogOut size={19} strokeWidth={1.8} />
            Sign out
          </button>
        </div>
      </aside>
      <button
        className={`mobile-overlay ${mobileNav ? "open" : ""}`}
        aria-label="Close navigation"
        aria-hidden={mobileNav ? undefined : true}
        tabIndex={mobileNav ? undefined : -1}
        onClick={() => setMobileNav(false)}
      />
      <div className="main-shell">
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            aria-label="Show sidebar"
            onClick={() => {
              if (window.matchMedia("(max-width: 850px)").matches)
                setMobileNav(true);
              else setHidden(false);
            }}
          >
            <PanelLeft size={20} />
          </button>
          {parent && (
            <Link
              href={parent.href}
              className="back-button"
              aria-label={`Back to ${parent.label}`}
              onClick={guard}
            >
              <ChevronLeft size={22} strokeWidth={2.2} aria-hidden="true" />
              <span>{parent.label}</span>
            </Link>
          )}
          <div className="topbar-actions">
            <span
              className="avatar dark small profile-button"
              title={`${access.display_name} · ${access.email}`}
              aria-label={`Signed in as ${access.display_name}`}
            >
              {initials(access.display_name)}
            </span>
          </div>
        </header>
        <main tabIndex={-1} id="platform-content" className="main-content">
          {children}
        </main>
      </div>
      <nav className="tab-bar" aria-label="Main">
        {[
          { href: "/", label: "Overview", Icon: HeartPulse },
          { href: "/browse", label: "Browse", Icon: LayoutGrid },
        ].map(({ href, label, Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname !== "/";
          return (
            <Link
              key={href}
              href={href}
              className={`tab-bar-item ${active ? "active" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={guard}
            >
              <Icon size={22} strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/** Section heading used on every platform page. */
export function PlatformHeading({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <p className="eyebrow">Platform team</p>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </div>
  );
}

/** For a page whose role the signed-in person lacks. */
export function RoleRequired({ roles }: { roles: PlatformRole[] }) {
  const { access } = usePlatform();
  if (hasRole(access, ...roles)) return null;
  return (
    <section className="panel">
      <div className="empty">
        <h3>Your platform role does not include this section</h3>
        <p>Ask a platform administrator if you need access.</p>
      </div>
    </section>
  );
}
