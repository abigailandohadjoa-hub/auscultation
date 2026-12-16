import { UserFacingError } from "./errors";
import { requireSupabase } from "./supabase";
import type { Organization } from "./model";

export async function registerWorkspace(
  name: string,
  kind: Organization["kind"],
) {
  if (name.trim().length < 2 || name.trim().length > 120)
    throw new UserFacingError("Enter a workspace name between 2 and 120 characters.");
  const { data, error } = await requireSupabase().rpc("create_workspace", {
    workspace_name: name.trim(),
    workspace_kind: kind,
  });
  if (error) throw error;
  return String(data);
}
