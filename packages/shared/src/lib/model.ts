export type Area = "clinician" | "organization";
export type Role = "owner" | "admin" | "clinician";
export type ExamMode = "Heart" | "Lungs" | "Heart & lungs";
export type ExamStatus = "Draft" | "Ready for review" | "Signed";
export type ExamRelation = "Follow-up" | "Amendment";
export type RecordingQuality = "Unassessed" | "Usable" | "Not usable";
export const qualityIssues = [
  "Background noise",
  "Interruption",
  "Clipping",
  "Too little usable audio",
  "Other",
] as const;
export type QualityIssue = (typeof qualityIssues)[number];
/** Which patients a clinician can open without asking. */
export type ClinicalAccess = "organization" | "department" | "own";

export interface Organization {
  id: string;
  name: string;
  kind: "hospital" | "independent";
  status:
    | "active"
    | "pending"
    | "information_requested"
    | "suspended"
    | "rejected";
  /** The platform team's latest message about the organization's review. */
  review_message?: string;
}

export interface Patient {
  id: string;
  workspace_id: string;
  full_name: string;
  date_of_birth: string;
  reference: string;
  sex: "Female" | "Male" | "Other" | "Unspecified";
  created_at: string;
  /** Set by the database: the clinician who registered the patient and their department. */
  created_by?: string | null;
  department?: string;
}

export interface Recording {
  id: string;
  workspace_id: string;
  exam_id: string;
  site: string;
  mode: "Heart" | "Lungs";
  duration: number;
  mime_type: string;
  source: "Browser microphone";
  /** A usability check of the audio, separate from clinical findings. */
  quality: RecordingQuality;
  quality_issues?: QualityIssue[];
  quality_note?: string;
  quality_method?: "Clinician review" | null;
  quality_assessed_by?: string | null;
  quality_assessed_at?: string | null;
  /** Set on a new recording that replaces an earlier one at the same site. */
  replaces_recording_id?: string | null;
  /** Set on a recording once its replacement is safely stored. */
  superseded_by?: string | null;
  /** The registered device the clinician recorded using, if any. */
  device_id?: string | null;
  upload_status?: "pending" | "ready";
  created_by?: string;
  sha256?: string;
  byte_size?: number;
  storage_path: string | null;
  created_at: string;
}

export interface Examination {
  id: string;
  workspace_id: string;
  patient_id: string;
  mode: ExamMode;
  indication: string;
  notes: string;
  recording_authorized: boolean;
  status: ExamStatus;
  created_by: string;
  created_at: string;
  signed_at: string | null;
  signed_by?: string | null;
  revision?: number;
  /** A follow-up or amendment points back to the examination it continues. */
  related_exam_id?: string | null;
  relation?: ExamRelation | null;
  relation_reason?: string;
}

export interface Member {
  id: string;
  workspace_id: string;
  user_id: string | null;
  display_name: string;
  email: string;
  role: Role;
  department: string;
  status?: "active" | "inactive";
  department_head?: boolean;
  clinical_access?: ClinicalAccess;
}

export interface Invitation {
  id: string;
  workspace_id: string;
  email: string;
  role: "admin" | "clinician";
  department: string;
  clinical_access?: ClinicalAccess;
  status: "pending" | "revoked" | "accepted";
  created_at: string;
  expires_at: string;
}

/** An invitation addressed to the signed-in account, as my_pending_invitations returns it. */
export interface PendingInvitation {
  id: string;
  workspace_name: string;
  role: "admin" | "clinician";
  department: string;
  expires_at: string;
}

export interface Snapshot {
  version: 1;
  user_id: string;
  display_name: string;
  organizations: Organization[];
  patients: Patient[];
  exams: Examination[];
  recordings: Recording[];
  members: Member[];
  invitations: Invitation[];
  departments: Department[];
  devices: Device[];
  referrals: Referral[];
  tickets: SupportTicket[];
  activities: WorkspaceActivity[];
  policies: WorkspacePolicy[];
  ticket_events: SupportTicketEvent[];
  service_notices: ServiceNotice[];
  /** Loaded only when the account has no workspace yet. */
  pending_invitations?: PendingInvitation[];
}

export interface Department {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  created_at: string;
}

export interface Device {
  id: string;
  workspace_id: string;
  name: string;
  serial_number: string;
  model: string;
  department: string;
  status: "Available" | "In service" | "Maintenance" | "Retired";
  notes: string;
  created_at: string;
}

export interface Referral {
  id: string;
  workspace_id: string;
  exam_id: string;
  created_by: string;
  recipient_id: string;
  reason: string;
  priority: "Routine" | "Urgent";
  status:
    | "Awaiting review"
    | "In review"
    | "Needs information"
    | "Completed"
    | "Revoked";
  response: string;
  disclosure_authorized: boolean;
  created_at: string;
  updated_at: string;
}

export interface SupportTicket {
  id: string;
  workspace_id: string;
  created_by: string;
  subject: string;
  category:
    | "Device"
    | "Recording"
    | "Synchronization"
    | "Account access"
    | "Privacy"
    | "Other";
  priority: "Normal" | "High";
  description: string;
  status: "Open" | "In progress" | "Resolved";
  resolution: string;
  created_at: string;
  updated_at: string;
  escalation_status?: EscalationStatus;
  responsible_team?: ResponsibleTeam;
  escalated_at?: string | null;
}

export type EscalationStatus =
  | "Not escalated"
  | "Escalated"
  | "Investigating"
  | "Resolved";
export type ResponsibleTeam =
  | "Organization"
  | "Platform support"
  | "Infrastructure"
  | "Clinical analysis";

export interface SupportTicketEvent {
  id: string;
  ticket_id: string;
  workspace_id: string;
  kind: "Escalated" | "Update" | "Resolved";
  escalation_status: EscalationStatus;
  responsible_team: ResponsibleTeam;
  note: string;
  actor_name: string;
  actor_side: "Platform" | "Organization";
  created_at: string;
}

/** An open platform incident, in the plain language shown to every user. */
export interface ServiceNotice {
  id: string;
  title: string;
  severity: "Minor" | "Major" | "Critical";
  status: "Investigating" | "Identified" | "Monitoring" | "Resolved";
  message: string;
  started_at: string;
}

export interface WorkspaceActivity {
  id: string;
  workspace_id: string;
  actor: string;
  actor_id?: string | null;
  action: string;
  category:
    | "Examination"
    | "Patient"
    | "Team"
    | "Device"
    | "Settings"
    | "Support"
    | "Referral";
  created_at: string;
}

export interface WorkspacePolicy {
  id: string;
  workspace_id: string;
  require_recording_authorization: boolean;
  allow_audio_download: boolean;
  allow_internal_referrals: boolean;
  offline_access: "Disabled" | "Authorized device only";
  retention_days: number;
  retention_hold: boolean;
  policy_notes: string;
  updated_at: string;
}

export interface DepartmentOverview {
  department: string;
  members: {
    id: string;
    display_name: string;
    email: string;
    role: Role;
    status: "active" | "inactive";
    department_head: boolean;
  }[];
  devices: Pick<Device, "id" | "name" | "serial_number" | "model" | "status">[];
  exams_30d: number;
  signed_30d: number;
  awaiting_signature: number;
  recordings_30d: number;
  by_clinician: {
    member_id: string;
    display_name: string;
    exams_30d: number;
    awaiting_signature: number;
  }[];
}

export function ageFromDate(date: string) {
  const birth = new Date(date + "T00:00:00");
  const today = new Date();
  let years = today.getFullYear() - birth.getFullYear();
  if (
    today.getMonth() < birth.getMonth() ||
    (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())
  )
    years--;
  return years;
}

export function initials(name: string) {
  return name
    .replace(/^Dr\.?\s+/, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("");
}

export function formatDate(date: string) {
  const value = /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(date + "T00:00:00")
    : new Date(date);
  return value.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** A request for, or grant of, access to one patient's records. */
export interface PatientAccessRequest {
  id: string;
  patient_id: string;
  patient_reference: string;
  patient_initials: string;
  patient_department: string;
  user_id: string;
  requester_name: string;
  reason: string;
  emergency: boolean;
  status: "requested" | "approved" | "denied" | "revoked" | "expired";
  expires_at: string | null;
  decided_by_name: string | null;
  decision_note: string;
  decided_at: string | null;
  reviewed_at: string | null;
  created_at: string;
  is_mine: boolean;
  can_decide: boolean;
}

/** What a clinician learns when looking up a patient number they cannot open. */
export interface PatientLookup {
  id: string;
  reference: string;
  initials: string;
  birth_year: number;
  department: string;
  has_access: boolean;
  pending_request: boolean;
}
