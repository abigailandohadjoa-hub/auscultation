// Platform management data. Every call goes through a database function that checks
// the signed-in person's platform role and records the action in the platform audit
// log. None of them return patients, examinations, notes or audio.
import { supabase } from "@heartbeat/shared/lib/supabase";
import { UserFacingError } from "@heartbeat/shared/lib/errors";
import type {
  EscalationStatus,
  ResponsibleTeam,
  SupportTicketEvent,
} from "@heartbeat/shared/lib/model";

export const platformRoles = [
  "platform_admin",
  "reviewer",
  "support",
  "infrastructure",
  "analysis_governance",
] as const;
export type PlatformRole = (typeof platformRoles)[number];

export const roleLabels: Record<PlatformRole, string> = {
  platform_admin: "Platform administrator",
  reviewer: "Organization reviewer",
  support: "Support",
  infrastructure: "Infrastructure",
  analysis_governance: "Analysis governance",
};

export const roleDescriptions: Record<PlatformRole, string> = {
  platform_admin:
    "Manages the platform team and reads the audit log. Holds every other role.",
  reviewer:
    "Approves, declines, suspends and requests information from organizations.",
  support: "Works escalated support tickets and records incidents.",
  infrastructure:
    "Watches reliability, records incidents and plans and approves releases.",
  analysis_governance:
    "Reviews escalations about clinical analysis. Read-only elsewhere.",
};

export interface PlatformAccess {
  display_name: string;
  email: string;
  roles: PlatformRole[];
}

export type OrganizationStatus =
  | "pending"
  | "information_requested"
  | "active"
  | "suspended"
  | "rejected";

export interface PlatformOrganization {
  id: string;
  name: string;
  kind: "hospital" | "independent";
  status: OrganizationStatus;
  created_at: string;
  owner_name: string | null;
  owner_email: string | null;
  owner_verified: boolean;
  active_members: number;
  clinicians: number;
  administrators: number;
  review_message: string;
  last_review_at: string | null;
  open_escalations: number;
}

export interface WorkspaceReview {
  id: string;
  decision: OrganizationStatus | "response";
  message: string;
  internal_note: string;
  actor_name: string;
  actor_side: "Platform" | "Organization";
  created_at: string;
}

export interface OrganizationDetail {
  reviews: WorkspaceReview[];
  departments: number;
  devices: number;
  pending_invitations: number;
  exams_30d: number;
  recordings_30d: number;
  tickets: {
    id: string;
    subject: string;
    category: string;
    status: string;
    escalation_status: EscalationStatus;
    created_at: string;
  }[];
}

export interface QueueTicket {
  id: string;
  workspace_id: string;
  workspace_name: string;
  subject: string;
  category: string;
  priority: "Normal" | "High" | "Urgent";
  description: string;
  status: string;
  escalation_status: EscalationStatus;
  responsible_team: ResponsibleTeam;
  escalated_at: string;
  created_at: string;
  updated_at: string;
}

export interface Reliability {
  organizations_active: number;
  organizations_awaiting_review: number;
  organizations_information_requested: number;
  clinicians_active: number;
  exams_7d: number;
  recordings_7d: number;
  open_escalations: number;
  active_incidents: number;
  stalled_uploads: {
    workspace_id: string;
    workspace_name: string;
    count: number;
    oldest: string;
  }[];
  email_failures: {
    workspace_id: string;
    workspace_name: string;
    count: number;
    latest: string;
  }[];
  escalations_by_team: Partial<Record<ResponsibleTeam, number>>;
}

export type IncidentSeverity = "Minor" | "Major" | "Critical";
export type IncidentStatus =
  | "Investigating"
  | "Identified"
  | "Monitoring"
  | "Resolved";

export interface Incident {
  id: string;
  title: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  affected: string;
  public_message: string;
  started_at: string;
  resolved_at: string | null;
  updated_at: string;
  updates: {
    id: string;
    status: IncidentStatus;
    note: string;
    actor_name: string;
    created_at: string;
  }[];
}

export type ReleaseStatus = "Planned" | "Approved" | "Released" | "Rolled back";
export interface Release {
  id: string;
  version: string;
  summary: string;
  rollback_plan: string;
  status: ReleaseStatus;
  created_by: string;
  created_by_name: string;
  approved_by_name: string | null;
  released_at: string | null;
  created_at: string;
  events: {
    id: string;
    status: ReleaseStatus;
    note: string;
    actor_name: string;
    created_at: string;
  }[];
}

export interface StaffMember {
  user_id: string;
  display_name: string;
  email: string;
  roles: PlatformRole[];
  status: "active" | "inactive";
  created_at: string;
}

export interface AuditEntry {
  id: string;
  actor_name: string;
  action: string;
  target_type: string;
  target_id: string | null;
  detail: string;
  created_at: string;
}

function client() {
  if (!supabase)
    throw new UserFacingError(
      "The platform service has not been configured for this app.",
    );
  return supabase;
}

async function call<T>(name: string, args?: Record<string, unknown>) {
  const { data, error } = await client().rpc(name, args);
  if (error) throw error;
  return data as T;
}

/** The signed-in person's platform access, or null for anyone not on the team. */
export const loadAccess = () => call<PlatformAccess | null>("my_platform_access");
export const loadOrganizations = () =>
  call<PlatformOrganization[]>("platform_workspaces");
export const loadOrganizationDetail = (id: string) =>
  call<OrganizationDetail>("platform_workspace_detail", {
    target_workspace: id,
  });
export const reviewOrganization = (
  id: string,
  decision: Exclude<OrganizationStatus, "pending">,
  message: string,
  internalNote: string,
) =>
  call<void>("platform_review_workspace", {
    target_workspace: id,
    decision,
    message: message.trim(),
    internal_note: internalNote.trim(),
  });

export const loadQueue = () => call<QueueTicket[]>("platform_support_queue");
export const loadTicketEvents = (ticket: string) =>
  call<SupportTicketEvent[]>("platform_ticket_events", { ticket });
export const updateTicket = (
  ticket: string,
  status: Exclude<EscalationStatus, "Not escalated">,
  team: ResponsibleTeam,
  note: string,
) =>
  call<void>("platform_update_ticket", {
    ticket,
    new_status: status,
    team,
    note: note.trim(),
  });

export const loadReliability = () => call<Reliability>("platform_reliability");
export const loadIncidents = () => call<Incident[]>("platform_incidents");
export const saveIncident = (
  incident: Pick<
    Incident,
    "id" | "title" | "severity" | "status" | "affected" | "public_message"
  >,
  note: string,
) =>
  call<void>("platform_save_incident", {
    incident_id: incident.id,
    incident_title: incident.title.trim(),
    incident_severity: incident.severity,
    incident_status: incident.status,
    affected_scope: incident.affected.trim(),
    message: incident.public_message.trim(),
    update_note: note.trim(),
  });

export const loadReleases = () => call<Release[]>("platform_releases");
export const saveRelease = (
  release: Pick<Release, "id" | "version" | "summary" | "rollback_plan">,
  status: ReleaseStatus,
  note: string,
) =>
  call<void>("platform_save_release", {
    release_id: release.id,
    release_version: release.version.trim(),
    release_summary: release.summary.trim(),
    release_rollback_plan: release.rollback_plan.trim(),
    release_status: status,
    note: note.trim(),
  });

export const loadStaff = () => call<StaffMember[]>("platform_staff_list");
export const saveStaff = (
  email: string,
  name: string,
  roles: PlatformRole[],
  status: "active" | "inactive",
) =>
  call<void>("platform_set_staff", {
    staff_email: email.trim(),
    staff_name: name.trim(),
    staff_roles: roles,
    staff_status: status,
  });
export const loadAudit = (rows = 300) =>
  call<AuditEntry[]>("platform_audit_log", { max_rows: rows });

export function hasRole(
  access: PlatformAccess | null,
  ...roles: PlatformRole[]
) {
  if (!access) return false;
  return (
    access.roles.includes("platform_admin") ||
    roles.some((role) => access.roles.includes(role))
  );
}

export function timeAgo(value: string) {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

export function dateTime(value: string) {
  return new Date(value).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
