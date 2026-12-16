/** An account email is contact information, never a person's display name. */
export function personName(
  name: string | null | undefined,
  fallback = "Your account",
) {
  const value = name?.trim();
  return value && !value.includes("@") ? value : fallback;
}

export function memberName(member: { display_name: string; role: string }) {
  return personName(
    member.display_name,
    member.role === "owner" ? "Organization owner" : "Team member",
  );
}

/** The owner of a hospital/clinic workspace is the organization's own account, not a person on the team. */
export function isOrganizationAccount(
  member: { role: string } | null | undefined,
  workspace: { kind: string },
) {
  return member?.role === "owner" && workspace.kind === "hospital";
}
