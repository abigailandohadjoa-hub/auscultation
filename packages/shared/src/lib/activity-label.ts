/** Public activity labels exclude internal table names and operator review notes. */
export function activityLabel(action: string) {
  const value = action.replaceAll("_", " ").trim().toLowerCase();
  const review = /^workspace (active|pending|suspended|rejected)(?::|$)/.exec(
    value,
  );
  if (review)
    return (
      {
        active: "Organization activated",
        pending: "Organization submitted for review",
        suspended: "Organization access suspended",
        rejected: "Organization registration declined",
      } as Record<string, string>
    )[review[1]];
  const labels: Record<string, string> = {
    "workspace members created": "Team member added",
    "workspace members updated": "Team member access updated",
    "workspace policies created": "Organization policies created",
    "workspace policies updated": "Organization policies updated",
    "patients created": "Patient record created",
    "patients updated": "Patient record updated",
    "examinations created": "Examination created",
    "examinations updated": "Examination updated",
    "departments created": "Department created",
    "departments updated": "Department updated",
    "devices created": "Device added",
    "devices updated": "Device details updated",
    "referrals created": "Referral created",
    "referrals updated": "Referral updated",
    "support tickets created": "Support ticket created",
    "support tickets updated": "Support ticket updated",
    "invitations created": "Invitation created",
    "invitations updated": "Invitation updated",
    "invitation email accepted for sending": "Invitation email queued",
    "invitation email submission unconfirmed": "Invitation email not confirmed",
    "incomplete recording discarded": "Incomplete recording discarded",
  };
  return labels[value] || "Organization activity recorded";
}
