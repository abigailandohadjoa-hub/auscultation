"use client";

import {
  useCallback,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  Check,
  HeartPulse,
  LoaderCircle,
  Mail,
  X,
} from "lucide-react";
import type { Area, Snapshot } from "../lib/model";
import { loadSnapshot } from "../lib/repository";
import { supabase, configurationError } from "../lib/supabase";
import { removeLegacyPreview } from "../lib/legacy-cleanup";
import { errorMessage } from "../lib/errors";
import { AuthScreen } from "./forms/auth-screen";
import { AuthFrame } from "./forms/auth-frame";
import { Onboarding } from "./forms/onboarding";
import { PendingInvitations } from "./forms/pending-invitations";
import { ServiceNotices, WorkspaceReviewPanel } from "./workspace-review";
import { ChooseNewPassword } from "./forms/password-recovery";
import {
  WorkspaceContext,
  type WorkspaceContextValue,
  type WorkspaceModal,
} from "./workspace-context";
import { AppShell } from "./app-shell";
import { WorkspaceDialogs } from "./workspace-dialogs";
import { Empty } from "./ui";

export function WorkspaceLayout({
  area,
  children,
}: {
  area: Area;
  children: ReactNode;
}) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [workspaceId, setWorkspaceId] = useState("");
  const [modal, setModal] = useState<WorkspaceModal>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [online, setOnline] = useState(true);
  const [toast, setToast] = useState("");
  const [invitation, setInvitation] = useState("");
  const [recovering, setRecovering] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [settingUpOwn, setSettingUpOwn] = useState(false);

  const selectedWorkspace = useRef("");
  const generation = useRef(0);
  const active = useRef(true);
  const busyRef = useRef(modalBusy);
  busyRef.current = modalBusy;
  const reload = useCallback(async () => {
    const request = ++generation.current;
    try {
      const value = await loadSnapshot(selectedWorkspace.current, area);
      if (!active.current || request !== generation.current) return;
      setSnapshot(value);
      const chosen =
        value?.organizations.find(
          (item) => item.id === selectedWorkspace.current,
        ) || value?.organizations[0];
      selectedWorkspace.current = chosen?.id || "";
      setWorkspaceId(chosen?.id || "");
      setError("");
    } catch (failure) {
      if (active.current && request === generation.current)
        setError(
          errorMessage(
            failure,
            "Unable to reach the workspace service. Your unsaved work has not been uploaded.",
          ),
        );
      throw failure;
    } finally {
      if (active.current && request === generation.current) setLoading(false);
    }
  }, [area]);

  useEffect(() => {
    active.current = true;
    removeLegacyPreview();
    const url = new URL(window.location.href);
    setInvitation(url.searchParams.get("invitation") || "");
    if (url.searchParams.get("error_description"))
      setError(url.searchParams.get("error_description")!);
    if (url.searchParams.get("recovery") === "1") setRecovering(true);
    setOnline(navigator.onLine);
    if (!configurationError()) void reload().catch(() => {});
    else setLoading(false);
    const refresh = () => {
      if (navigator.onLine && !busyRef.current) void reload().catch(() => {});
    };
    const connectionChanged = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) refresh();
    };
    const visibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("online", connectionChanged);
    window.addEventListener("offline", connectionChanged);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visibility);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 15000);
    const subscription = supabase?.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setRecovering(true);
        setLoading(false);
        return;
      }
      if (event === "SIGNED_OUT") {
        generation.current++;
        setSnapshot(null);
        setError("");
        setModal(null);
        setModalBusy(false);
        setWorkspaceId("");
        selectedWorkspace.current = "";
        return;
      }
      if (event !== "INITIAL_SESSION")
        window.setTimeout(() => {
          if (active.current) refresh();
        }, 0);
    });
    return () => {
      active.current = false;
      generation.current++;
      window.clearInterval(timer);
      window.removeEventListener("online", connectionChanged);
      window.removeEventListener("offline", connectionChanged);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", visibility);
      subscription?.data.subscription.unsubscribe();
    };
  }, [reload]);

  useEffect(() => {
    if (!supabase || !workspaceId) return;
    let timer: ReturnType<typeof setTimeout>;
    const channel = supabase
      .channel(`workspace-refresh:${workspaceId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "workspace_refresh",
          filter: `workspace_id=eq.${workspaceId}`,
        },
        () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            if (!busyRef.current) void reload().catch(() => {});
          }, 300);
        },
      )
      .subscribe();
    return () => {
      clearTimeout(timer);
      void supabase?.removeChannel(channel);
    };
  }, [workspaceId, reload]);

  useEffect(() => {
    if (!modalBusy) return;
    const protectRecording = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const protectNavigation = (event: MouseEvent) => {
      const anchor = (
        event.target as Element | null
      )?.closest<HTMLAnchorElement>("a[href]");
      if (
        !anchor ||
        anchor.hasAttribute("download") ||
        anchor.href.startsWith("blob:") ||
        (anchor.target && anchor.target !== "_self")
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setToast(
        "Wait for the current action to finish before leaving this page.",
      );
    };
    window.addEventListener("beforeunload", protectRecording);
    document.addEventListener("click", protectNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", protectRecording);
      document.removeEventListener("click", protectNavigation, true);
    };
  }, [modalBusy]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const closeModal = useCallback(() => {
    setModal(null);
    setModalBusy(false);
  }, []);

  if (configurationError())
    return (
      <AuthFrame
        title="The app is unavailable right now"
        description="Contact your organization administrator if you need help accessing the app."
        eyebrow="Workspace connection"
      >
        <div className="form-fields">
          <p role="alert" className="inline-error">
            {process.env.NODE_ENV === "development"
              ? `${configurationError()} Run npm run check:env to see what to fix.`
              : "The service is unavailable. Please try again later."}
          </p>
        </div>
      </AuthFrame>
    );
  if (loading)
    return (
      <div className="loading-screen" role="status" aria-busy="true">
        <div className="brand-mark">
          <HeartPulse size={24} />
        </div>
        <LoaderCircle className="spin" size={22} />
        <p>Opening your workspace…</p>
      </div>
    );
  if (recovering)
    return (
      <ChooseNewPassword
        onComplete={async () => {
          await reload();
          window.history.replaceState(null, "", window.location.pathname);
          setRecovering(false);
        }}
      />
    );
  if (error && !snapshot && !recovering)
    return (
      <AuthFrame
        title="Workspace unavailable"
        description="Try connecting again to continue to your workspace."
        eyebrow="Workspace connection"
      >
        <div className="form-fields">
          <p role="alert" className="inline-error">
            {error}
          </p>
          <button
            className="button primary"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </div>
      </AuthFrame>
    );
  if (!snapshot)
    return (
      <AuthScreen
        area={area}
        invited={Boolean(invitation)}
        onAuthenticated={reload}
      />
    );
  if (invitation && supabase)
    return (
      <AuthFrame
        title="Join your team"
        description="Accept the invitation using the email address it was created for."
        eyebrow="Team invitation"
      >
        <div className="form-fields">
          {error && (
            <p role="alert" className="inline-error">
              {error}
            </p>
          )}
          <button
            className="button primary"
            disabled={accepting}
            aria-busy={accepting}
            onClick={async () => {
              setAccepting(true);
              setError("");
              try {
                const result = await supabase!.rpc("accept_invitation", {
                  invitation_id: invitation,
                });
                if (result.error) throw result.error;
                window.history.replaceState(null, "", window.location.pathname);
                setInvitation("");
                await reload();
              } catch (failure) {
                setError(
                  errorMessage(failure, "Invitation could not be accepted."),
                );
              } finally {
                setAccepting(false);
              }
            }}
          >
            {accepting ? "Joining…" : "Accept invitation"}
            {accepting ? (
              <LoaderCircle size={18} className="spin" aria-hidden="true" />
            ) : (
              <ChevronRight size={18} aria-hidden="true" />
            )}
          </button>
          <button
            className="button secondary"
            disabled={accepting}
            onClick={async () => {
              await supabase?.auth.signOut();
            }}
          >
            Use a different account
          </button>
          <button
            className="text-button"
            disabled={accepting}
            onClick={() => {
              setInvitation("");
              window.history.replaceState(null, "", window.location.pathname);
            }}
          >
            Return to workspace
          </button>
        </div>
      </AuthFrame>
    );
  if (
    !snapshot.organizations.length &&
    snapshot.pending_invitations?.length &&
    !settingUpOwn
  )
    return (
      <PendingInvitations
        area={area}
        invitations={snapshot.pending_invitations}
        onAccepted={reload}
        onSetUpOwn={() => setSettingUpOwn(true)}
      />
    );
  if (!snapshot.organizations.length)
    return <Onboarding area={area} onCreated={reload} />;

  const workspace =
    snapshot.organizations.find((item) => item.id === workspaceId) ||
    snapshot.organizations[0];
  const membership = snapshot.members.find(
    (member) =>
      member.workspace_id === workspace.id &&
      member.user_id === snapshot.user_id,
  );
  const patients = snapshot.patients.filter(
    (item) => item.workspace_id === workspace.id,
  );
  const exams = snapshot.exams
    .filter((item) => item.workspace_id === workspace.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const invitations = snapshot.invitations.filter(
    (item) => item.workspace_id === workspace.id,
  );
  const canAdmin =
    membership?.status !== "inactive" &&
    (membership?.role === "owner" || membership?.role === "admin");
  // Organization accounts (hospital/clinic owners) manage people and do not practise;
  // the database enforces the same rule. An independent practice owner is the clinician.
  const isOrganizationAccount =
    membership?.role === "owner" && workspace.kind === "hospital";
  const canPractice =
    membership?.status !== "inactive" &&
    (membership?.role === "clinician" ||
      (membership?.role === "owner" && workspace.kind === "independent"));
  const value: WorkspaceContextValue = {
    snapshot,
    area,
    workspace,
    membership,
    patients,
    exams,
    recordings: snapshot.recordings.filter(
      (item) =>
        item.workspace_id === workspace.id && item.upload_status !== "pending",
    ),
    members: snapshot.members.filter(
      (item) => item.workspace_id === workspace.id,
    ),
    invitations,
    departments: snapshot.departments.filter(
      (item) => item.workspace_id === workspace.id,
    ),
    devices: snapshot.devices.filter(
      (item) => item.workspace_id === workspace.id,
    ),
    referrals: snapshot.referrals.filter(
      (item) => item.workspace_id === workspace.id,
    ),
    tickets: snapshot.tickets.filter(
      (item) => item.workspace_id === workspace.id,
    ),
    ticketEvents: (snapshot.ticket_events ?? []).filter(
      (item) => item.workspace_id === workspace.id,
    ),
    activities: snapshot.activities
      .filter((item) => item.workspace_id === workspace.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    policy: snapshot.policies.find(
      (item) => item.workspace_id === workspace.id,
    ),
    activeInvitations: invitations.filter(
      (item) =>
        item.status === "pending" && new Date(item.expires_at) > new Date(),
    ),
    canAdmin,
    canPractice,
    online,
    modal,
    modalBusy,
    setModalBusy,
    openModal: (next) => {
      if (modalBusy) return;
      if (next?.type === "exam") {
        router.push(`/examinations/${next.id}`);
        return;
      }
      if (next?.type === "patient-detail") {
        router.push(`/patients/${next.id}`);
        return;
      }
      setModal(next);
    },
    closeModal,
    reload,
    notify: setToast,
    patientForExam: (exam) =>
      patients.find((patient) => patient.id === exam.patient_id),
    switchWorkspace: (id) => {
      closeModal();
      if (selectedWorkspace.current === id) return;
      generation.current++;
      selectedWorkspace.current = id;
      setLoading(true);
      void reload().catch(() => {
        setSnapshot(null);
      });
    },
  };

  return (
    <WorkspaceContext.Provider value={value}>
      <AppShell>
        {error && (
          <div className="warning-banner" role="alert">
            {error}
            <button
              className="text-button"
              disabled={modalBusy}
              onClick={() => void reload().catch(() => {})}
            >
              Retry connection
            </button>
          </div>
        )}
        <ServiceNotices />
        {workspace.status !== "active" ? (
          <WorkspaceReviewPanel />
        ) : area === "clinician" && isOrganizationAccount ? (
          <div className="panel">
            <Empty title="This is your organization’s account">
              Organization accounts manage the team and don’t use the
              clinician app. Invite clinicians from the organization app; they
              sign in here with their own accounts.
            </Empty>
            <div className="feedback-actions organization-redirect">
              <a
                className="button primary"
                href={process.env.NEXT_PUBLIC_ORGANIZATION_URL || "#"}
              >
                Open the organization app
              </a>
            </div>
          </div>
        ) : (area === "organization" ? !canAdmin : !canPractice) ? (
          <div className="panel">
            <Empty title="You don’t have access to this app">
              Ask your organization administrator to review your role and
              access.
            </Empty>
          </div>
        ) : (
          children
        )}
      </AppShell>
      <WorkspaceDialogs />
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
    </WorkspaceContext.Provider>
  );
}
