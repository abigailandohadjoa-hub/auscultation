"use client";

import { useState } from "react";
import { CircleAlert, ShieldCheck } from "lucide-react";
import { respondToInformationRequest } from "../lib/operations";
import { errorMessage } from "../lib/errors";
import { FieldError } from "./field-error";
import { Status } from "./ui";
import { useWorkspace } from "./workspace-context";

const titles = {
  pending: "Organization awaiting verification",
  information_requested: "The platform team needs more information",
  suspended: "Organization access suspended",
  rejected: "Organization registration declined",
  active: "",
} as const;

/** Shown in place of the app while an organization is not active. */
export function WorkspaceReviewPanel() {
  const { workspace, canAdmin, reload, notify } = useWorkspace();
  const [response, setResponse] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const status = workspace.status;
  const message = workspace.review_message?.trim();
  return (
    <div className="panel pending-panel">
      <ShieldCheck size={36} />
      <h2>{titles[status]}</h2>
      <p>
        {status === "pending"
          ? `${workspace.name} has been registered. Access becomes available after the platform team verifies and activates it.`
          : status === "information_requested"
            ? canAdmin
              ? "Answer the request below. Your registration returns to review when you send it."
              : "An administrator of your organization needs to answer the platform team."
            : "The platform team’s message is below. Contact them through your organization’s administrator."}
      </p>
      {message && status !== "pending" && (
        <blockquote className="review-message">
          <small>From the HeartBeat platform team</small>
          {message}
        </blockquote>
      )}
      {status === "information_requested" && canAdmin && (
        <form
          className="review-response"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            try {
              await respondToInformationRequest(workspace.id, response);
              await reload();
              notify("Information sent to the platform team.");
              setResponse("");
            } catch (failure) {
              setError(errorMessage(failure, "Your answer could not be sent."));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Your answer
            <textarea
              rows={4}
              required
              minLength={5}
              maxLength={2000}
              value={response}
              disabled={busy}
              onChange={(event) => setResponse(event.target.value)}
            />
          </label>
          <FieldError message={error} />
          <button
            className="button primary"
            disabled={busy || response.trim().length < 5}
          >
            {busy ? "Sending…" : "Send to platform team"}
          </button>
        </form>
      )}
      <Status value={status} />
    </div>
  );
}

/** Open incidents from the platform team, in plain language. */
export function ServiceNotices() {
  const { snapshot } = useWorkspace();
  const notices = snapshot.service_notices ?? [];
  if (!notices.length) return null;
  return (
    <>
      {notices.map((notice) => (
        <div
          key={notice.id}
          role="status"
          className={`service-notice ${notice.severity === "Critical" ? "critical" : ""}`}
        >
          <CircleAlert size={18} aria-hidden="true" />
          <div>
            <strong>{notice.title}</strong>
            {notice.message}
          </div>
        </div>
      ))}
    </>
  );
}
