"use client";
import type { Area } from "../../lib/model";
import { applicationUrl } from "../../lib/app-links";
import { AuthFrame } from "./auth-frame";
import { WorkspaceRegistrationForm } from "./workspace-registration-form";

// Hospitals and clinics are organization accounts and cannot use the clinician app,
// so the clinician app only sets up an independent practice and points
// organizations to the organization app.
export function Onboarding({
  area,
  onCreated,
}: {
  area: Area;
  onCreated: () => Promise<void>;
}) {
  const clinician = area === "clinician";
  return (
    <AuthFrame
      title={clinician ? "Set up your practice" : "Set up your workspace"}
      description={
        clinician
          ? "Waiting to join a hospital or clinic? Ask them to invite this email address, then sign in again. Or set up your own independent practice."
          : "Create an independent practice or register your organization for verification."
      }
      eyebrow={clinician ? "No workspace yet" : "Workspace registration"}
    >
      <WorkspaceRegistrationForm
        onCreated={onCreated}
        kinds={clinician ? ["independent"] : undefined}
      />
      {clinician && (
        <p className="helper onboarding-organization-link">
          Registering a hospital or clinic?{" "}
          <a href={applicationUrl("organization")}>Use the organization app</a>
        </p>
      )}
    </AuthFrame>
  );
}
