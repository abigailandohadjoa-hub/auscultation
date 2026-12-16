// Patient access levels and requests (migration 010). Every check happens in the
// database; these helpers only call its functions and word the results.
import { UserFacingError } from "./errors";
import type { ClinicalAccess, PatientAccessRequest, PatientLookup } from "./model";
import { missingFeature } from "./repository";
import { requireSupabase } from "./supabase";

export const accessLevels: {
  value: ClinicalAccess;
  label: string;
  description: string;
}[] = [
  {
    value: "organization",
    label: "All patients",
    description: "Every patient in the organization.",
  },
  {
    value: "department",
    label: "Their department",
    description: "Patients registered in their department.",
  },
  {
    value: "own",
    label: "Their own patients",
    description: "Only patients they register or examine.",
  },
];

export function accessLabel(value: ClinicalAccess | undefined) {
  return accessLevels.find((level) => level.value === (value ?? "organization"))!.label;
}

export const accessDurations = [
  { hours: 8, label: "8 hours" },
  { hours: 24, label: "24 hours" },
  { hours: 72, label: "3 days" },
  { hours: 168, label: "7 days" },
  { hours: 720, label: "30 days" },
];

/** False until migration 010 is applied; screens then explain instead of failing. */
export async function loadAccessRequests(
  workspaceId: string,
): Promise<PatientAccessRequest[] | null> {
  const { data, error } = await requireSupabase().rpc("patient_access_requests", {
    target_workspace: workspaceId,
  });
  if (error) {
    if (missingFeature(error)) return null;
    throw error;
  }
  return (data ?? []) as PatientAccessRequest[];
}

export async function findPatientForAccess(workspaceId: string, reference: string) {
  if (!reference.trim()) throw new UserFacingError("Enter the patient number.");
  const { data, error } = await requireSupabase().rpc("find_patient_for_access", {
    target_workspace: workspaceId,
    patient_reference: reference.trim(),
  });
  if (error) throw error;
  return (data ?? null) as PatientLookup | null;
}

export async function requestPatientAccess(patientId: string, reason: string, emergency: boolean) {
  if (reason.trim().length < 10)
    throw new UserFacingError("Explain why you need access (at least 10 characters).");
  const { error } = await requireSupabase().rpc("request_patient_access", {
    target_patient: patientId,
    request_reason: reason.trim(),
    is_emergency: emergency,
  });
  if (error) throw error;
}

export async function decidePatientAccess(
  requestId: string,
  approve: boolean,
  hours: number | null,
  note: string,
) {
  const { error } = await requireSupabase().rpc("decide_patient_access", {
    grant_id: requestId,
    approve,
    hours,
    note: note.trim(),
  });
  if (error) throw error;
}

/** Withdraw a request, end access early, or (reviewed) sign off an emergency access. */
export async function endPatientAccess(requestId: string, reviewed = false) {
  const { error } = await requireSupabase().rpc("end_patient_access", {
    grant_id: requestId,
    mark_reviewed: reviewed,
  });
  if (error) throw error;
}

export async function setMemberAccess(memberId: string, access: ClinicalAccess) {
  const { error } = await requireSupabase().rpc("set_member_access", {
    member_id: memberId,
    access,
  });
  if (error) throw error;
}
