import { UserFacingError } from "./errors";
import type {
  PendingInvitation,
  Area,
  Examination,
  Invitation,
  Patient,
  Recording,
  RecordingQuality,
  QualityIssue,
  ServiceNotice,
  Snapshot,
} from "./model";
import { requireSupabase } from "./supabase";

const workspaceTables = [
  "patients",
  "examinations",
  "recordings",
  "workspace_members",
  "invitations",
  "departments",
  "devices",
  "referrals",
  "support_tickets",
  "workspace_activity",
  "workspace_policies",
  "support_ticket_events",
] as const;
type TableName = (typeof workspaceTables)[number] | "workspaces";

async function readRows(table: TableName, workspaceId?: string) {
  const client = requireSupabase();
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; ; offset += 500) {
    let query = client
      .from(table)
      .select("*")
      .order("id")
      .range(offset, offset + 499);
    if (workspaceId) query = query.eq("workspace_id", workspaceId);
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 500) return rows;
  }
}

export async function loadSnapshot(
  workspaceId?: string,
  area: Area = "clinician",
): Promise<Snapshot | null> {
  const client = requireSupabase();
  const { data: session, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session.session) return null;
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error) {
    if (error.status === 401 || error.status === 403) {
      await client.auth.signOut({ scope: "local" });
      return null;
    }
    throw error;
  }
  if (!user) return null;
  if (user.user_metadata.signup_flow === "organization") {
    const { error: registrationError } = await client.rpc(
      "complete_organization_signup",
    );
    if (registrationError) throw registrationError;
  }
  const organizations = (await readRows(
    "workspaces",
  )) as unknown as Snapshot["organizations"];
  const current =
    organizations.find((item) => item.id === workspaceId) || organizations[0];
  const snapshot: Snapshot = {
    version: 1,
    user_id: user.id,
    display_name: user.user_metadata.display_name || user.email || "Clinician",
    organizations,
    patients: [],
    exams: [],
    recordings: [],
    members: [],
    invitations: [],
    departments: [],
    devices: [],
    referrals: [],
    tickets: [],
    activities: [],
    policies: [],
    ticket_events: [],
    service_notices: [],
  };
  if (!current) {
    snapshot.pending_invitations = await loadPendingInvitations(client);
    return snapshot;
  }
  const mappings = {
    patients: "patients",
    examinations: "exams",
    recordings: "recordings",
    workspace_members: "members",
    invitations: "invitations",
    departments: "departments",
    devices: "devices",
    referrals: "referrals",
    support_tickets: "tickets",
    workspace_activity: "activities",
    workspace_policies: "policies",
    support_ticket_events: "ticket_events",
  } as const;
  // The organization application never requests patient notes or recordings.
  const tables = workspaceTables.filter((table) =>
    area === "organization"
      ? !["patients", "examinations", "recordings", "referrals"].includes(table)
      : !["invitations", "workspace_activity"].includes(table),
  );
  await Promise.all([
    ...tables.map(async (table) => {
      // Ticket history arrived with migration 009; before it is applied there is none.
      const rows =
        table === "support_ticket_events"
          ? await readRows(table, current.id).catch((error) =>
              missingFeature(error) ? [] : Promise.reject(error),
            )
          : await readRows(table, current.id);
      Object.assign(snapshot, { [mappings[table]]: rows });
    }),
    loadServiceNotices(client).then((notices) => {
      snapshot.service_notices = notices;
    }),
  ]);
  return snapshot;
}

/** True when a table or function from a newer migration is not installed yet. */
export function missingFeature(error: { code?: string } | null) {
  return ["PGRST202", "PGRST205", "42883", "42P01"].includes(error?.code ?? "");
}

async function loadServiceNotices(
  client: ReturnType<typeof requireSupabase>,
): Promise<ServiceNotice[]> {
  const { data, error } = await client.rpc("service_status");
  if (error) {
    if (missingFeature(error)) return [];
    throw error;
  }
  return (data ?? []) as ServiceNotice[];
}

async function loadPendingInvitations(
  client: ReturnType<typeof requireSupabase>,
): Promise<PendingInvitation[]> {
  const { data, error } = await client.rpc("my_pending_invitations");
  // Before migration 007 is applied the function does not exist; fall back to the link flow.
  if (error) {
    if (missingFeature(error)) return [];
    throw error;
  }
  return (data ?? []) as PendingInvitation[];
}

export async function savePatient(patient: Patient) {
  const { error } = await requireSupabase().from("patients").insert(patient);
  if (error) throw error;
}

export async function saveExam(exam: Examination) {
  const client = requireSupabase();
  const { data: existing, error: lookupError } = await client
    .from("examinations")
    .select("id")
    .eq("id", exam.id)
    .maybeSingle();
  if (lookupError) throw lookupError;
  const { revision, signed_at, signed_by, ...values } = exam;
  const { data, error } = existing
    ? await client
        .from("examinations")
        .update(values)
        .eq("id", exam.id)
        .eq("revision", revision ?? 0)
        .select("*")
        .single()
    : await client
        .from("examinations")
        .insert({ ...values, signed_at: null, signed_by: null })
        .select("*")
        .single();
  if (error) throw error;
  return data as Examination;
}

export async function createInvitation(invitation: Invitation) {
  const { error } = await requireSupabase().rpc("create_invitation", {
    invitation_id: invitation.id,
    target_workspace: invitation.workspace_id,
    recipient_email: invitation.email,
    assigned_role: invitation.role,
    assigned_department: invitation.department,
    // Sent only when narrower than the default, so older databases keep working.
    ...(invitation.clinical_access && invitation.clinical_access !== "organization"
      ? { assigned_access: invitation.clinical_access }
      : {}),
  });
  if (error) throw error;
}

export async function revokeInvitation(id: string) {
  const { error } = await requireSupabase().rpc("revoke_invitation", {
    invitation_id: id,
  });
  if (error) throw error;
}

async function digest(audio: Blob) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    await audio.arrayBuffer(),
  );
  return Array.from(new Uint8Array(bytes), (value) =>
    value.toString(16).padStart(2, "0"),
  ).join("");
}

export async function saveRecording(recording: Recording, audio: Blob) {
  const client = requireSupabase();
  const sha256 = await digest(audio);
  const { data, error: reservationError } = await client.rpc(
    "reserve_recording_upload",
    {
      recording_id: recording.id,
      target_exam: recording.exam_id,
      recording_site: recording.site,
      recording_mode: recording.mode,
      duration_seconds: recording.duration,
      audio_mime_type: recording.mime_type.split(";")[0],
      audio_sha256: sha256,
      audio_bytes: audio.size,
      // Sent only when used, so saving still works on a database without migration 008.
      ...(recording.replaces_recording_id
        ? { replaces_recording: recording.replaces_recording_id }
        : {}),
      ...(recording.device_id ? { source_device: recording.device_id } : {}),
    },
  );
  if (reservationError) throw reservationError;
  const reserved = data as Recording;
  if (reserved.upload_status === "ready") return;
  if (!reserved.storage_path)
    throw new UserFacingError(
      "Couldn’t start the upload. Try saving the recording again.",
    );
  const { error: uploadError } = await client.storage
    .from("recordings")
    .upload(reserved.storage_path, audio, {
      contentType: recording.mime_type.split(";")[0],
      upsert: false,
    });
  if (uploadError) {
    // A lost response may leave a complete object behind. Reuse it only after checking its content.
    const { data: existing, error: downloadError } = await client.storage
      .from("recordings")
      .download(reserved.storage_path);
    if (downloadError || !existing || (await digest(existing)) !== sha256)
      throw uploadError;
  }
  const { error } = await client.rpc("complete_recording_upload", {
    recording_id: recording.id,
  });
  if (error) throw error;
}

export async function discardRecordingUpload(recording: Recording) {
  const client = requireSupabase();
  const { data: cancelledPath, error } = await client.rpc(
    "cancel_recording_upload",
    { recording_id: recording.id },
  );
  if (error) throw error;
  const path = cancelledPath || recording.storage_path;
  if (path) {
    const { error: cleanupError } = await client.storage
      .from("recordings")
      .remove([path]);
    if (cleanupError)
      throw new UserFacingError(
        "Upload cancelled. Contact support to finish removing its audio file.",
      );
  }
}

export async function getAudio(recording: Recording): Promise<Blob> {
  if (!recording.storage_path || recording.upload_status === "pending")
    throw new UserFacingError(
      "This recording is still uploading. Wait before opening it.",
    );
  const { data, error } = await requireSupabase()
    .storage.from("recordings")
    .download(recording.storage_path);
  if (error) throw error;
  return data;
}

/** Records the clinician's usability check of a recording. */
export async function assessRecordingQuality(
  recording: Recording,
  quality: RecordingQuality,
  issues: QualityIssue[],
  note: string,
) {
  const { error } = await requireSupabase().rpc("assess_recording_quality", {
    recording_id: recording.id,
    assessment: quality,
    issues: quality === "Not usable" ? issues : [],
    note,
  });
  if (error) throw error;
}
