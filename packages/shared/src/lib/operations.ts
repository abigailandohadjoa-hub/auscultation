import { UserFacingError } from "./errors";
import type {
  DepartmentOverview,
  Department,
  Device,
  Member,
  Referral,
  SupportTicket,
  WorkspacePolicy,
} from "./model";

import { requireSupabase } from "./supabase";

export async function saveDepartment(department: Department) {
  const supabase = requireSupabase();
  if (department.name.trim().length < 2)
    throw new UserFacingError(
      "Enter a department name of at least two characters.",
    );

  const { error } = await supabase.from("departments").upsert(department);
  if (error) throw error;
}

export async function saveDevice(device: Device) {
  const supabase = requireSupabase();
  if (device.name.trim().length < 2 || !device.serial_number.trim())
    throw new UserFacingError("Enter a device name and serial number.");

  const { error } = await supabase.from("devices").upsert(device);
  if (error) throw error;
}

export async function updateMember(member: Member) {
  const supabase = requireSupabase();

  const { error } = await supabase.rpc("update_workspace_member", {
    member_id: member.id,
    assigned_role: member.role,
    assigned_department: member.department,
    member_status: member.status || "active",
  });
  if (error) throw error;
}

export async function savePolicy(policy: WorkspacePolicy) {
  const supabase = requireSupabase();

  const { error } = await supabase.from("workspace_policies").upsert(policy);
  if (error) throw error;
}

export async function renameWorkspace(workspaceId: string, name: string) {
  const supabase = requireSupabase();
  if (name.trim().length < 2)
    throw new UserFacingError(
      "Enter a workspace name of at least two characters.",
    );

  const { error } = await supabase.rpc("rename_workspace", {
    target_workspace: workspaceId,
    workspace_name: name.trim(),
  });
  if (error) throw error;
}

export async function createReferral(referral: Referral) {
  const supabase = requireSupabase();
  if (!referral.disclosure_authorized || !referral.reason.trim())
    throw new UserFacingError(
      "Add a referral reason and confirm sharing authorization.",
    );

  const { error } = await supabase.from("referrals").insert(referral);
  if (error) throw error;
}

export async function updateReferral(referral: Referral) {
  const supabase = requireSupabase();

  const { error } = await supabase
    .from("referrals")
    .update({
      status: referral.status,
      response: referral.response,
      updated_at: new Date().toISOString(),
    })
    .eq("id", referral.id)
    .select("id")
    .single();
  if (error) throw error;
}

export async function saveTicket(ticket: SupportTicket) {
  const supabase = requireSupabase();

  const { data: existing, error: lookup } = await supabase
    .from("support_tickets")
    .select("id")
    .eq("id", ticket.id)
    .maybeSingle();
  if (lookup) throw lookup;
  const { error } = existing
    ? await supabase
        .from("support_tickets")
        .update({
          status: ticket.status,
          resolution: ticket.resolution,
          updated_at: new Date().toISOString(),
        })
        .eq("id", ticket.id)
        .select("id")
        .single()
    : await supabase.from("support_tickets").insert({
        id: ticket.id,
        workspace_id: ticket.workspace_id,
        created_by: ticket.created_by,
        subject: ticket.subject,
        category: ticket.category,
        priority: ticket.priority,
        description: ticket.description,
        status: ticket.status,
        resolution: ticket.resolution,
        created_at: ticket.created_at,
        updated_at: ticket.updated_at,
      });
  if (error) throw error;
}

export async function updateProfile(displayName: string) {
  const supabase = requireSupabase();
  const name = displayName.trim();
  if (name.length < 2 || name.length > 150)
    throw new UserFacingError(
      "Enter your full name, between 2 and 150 characters.",
    );

  const { error } = await supabase.auth.updateUser({
    data: { display_name: name },
  });
  if (error) throw error;
  const { error: syncError } = await supabase.rpc("sync_my_profile");
  if (syncError) throw syncError;
}

export async function setDepartmentHead(member: Member, isHead: boolean) {
  const { error } = await requireSupabase().rpc("set_department_head", {
    member_id: member.id,
    is_head: isHead,
  });
  if (error) throw error;
}

export async function loadDepartmentOverview(workspaceId: string) {
  const { data, error } = await requireSupabase().rpc("department_overview", {
    target_workspace: workspaceId,
  });
  if (error) throw error;
  return data as DepartmentOverview;
}

export async function escalateTicket(ticket: SupportTicket, reason: string) {
  if (reason.trim().length < 5)
    throw new UserFacingError("Explain why the platform team is needed.");
  const { error } = await requireSupabase().rpc("escalate_support_ticket", {
    ticket: ticket.id,
    reason: reason.trim(),
  });
  if (error) throw error;
}

export async function respondToInformationRequest(
  workspaceId: string,
  response: string,
) {
  if (response.trim().length < 5)
    throw new UserFacingError("Add the information the platform team asked for.");
  const { error } = await requireSupabase().rpc(
    "respond_to_information_request",
    { target_workspace: workspaceId, response: response.trim() },
  );
  if (error) throw error;
}
