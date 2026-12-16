"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Dialog, Empty, Status } from "@heartbeat/shared/components/ui";
import { FieldError } from "@heartbeat/shared/components/field-error";
import { errorMessage } from "@heartbeat/shared/lib/errors";
import { formatDate } from "@heartbeat/shared/lib/model";
import {
  PlatformHeading,
  usePlatform,
  usePlatformData,
} from "../../../components/platform-layout";
import {
  dateTime,
  hasRole,
  loadOrganizationDetail,
  loadOrganizations,
  reviewOrganization,
  type OrganizationStatus,
  type PlatformOrganization,
} from "../../../lib/platform";

type Decision = Exclude<OrganizationStatus, "pending">;

const decisionCopy: Record<
  Decision,
  { action: string; title: string; prompt: string; done: string; needsMessage: boolean }
> = {
  active: {
    action: "Approve",
    title: "Approve this organization",
    prompt: "Message to the organization (optional)",
    done: "Organization approved.",
    needsMessage: false,
  },
  information_requested: {
    action: "Request information",
    title: "Request more information",
    prompt: "What does the organization need to send?",
    done: "Information requested.",
    needsMessage: true,
  },
  suspended: {
    action: "Suspend",
    title: "Suspend this organization",
    prompt: "Reason the organization will see",
    done: "Organization suspended.",
    needsMessage: true,
  },
  rejected: {
    action: "Decline",
    title: "Decline this registration",
    prompt: "Reason the organization will see",
    done: "Registration declined.",
    needsMessage: true,
  },
};

function availableDecisions(status: OrganizationStatus): Decision[] {
  switch (status) {
    case "pending":
      return ["active", "information_requested", "rejected"];
    case "information_requested":
      return ["active", "rejected"];
    case "active":
      return ["suspended"];
    case "suspended":
      return ["active", "rejected"];
    case "rejected":
      return ["active"];
  }
}

const decisionLabel: Record<string, string> = {
  active: "Approved",
  information_requested: "Information requested",
  suspended: "Suspended",
  rejected: "Declined",
  response: "Organization replied",
};

export default function OrganizationPage() {
  const { id } = useParams<{ id: string }>();
  const { access } = usePlatform();
  const canReview = hasRole(access, "reviewer");
  const list = usePlatformData(loadOrganizations);
  const detail = usePlatformData(() => loadOrganizationDetail(id), [id]);
  const [deciding, setDeciding] = useState<Decision | null>(null);
  const organization = list.data?.find((item) => item.id === id);

  if (list.data && !organization)
    return (
      <section className="panel">
        <Empty title="Organization not found">
          It may have been removed. Return to the organization list.
        </Empty>
      </section>
    );
  if (!organization)
    return <FieldError message={list.error} />;

  return (
    <>
      <PlatformHeading
        title={organization.name}
        description={
          organization.kind === "hospital"
            ? "Hospital or clinic"
            : "Independent practice"
        }
      >
        <Status value={organization.status} />
      </PlatformHeading>
      <FieldError message={detail.error} />
      {canReview && (
        <div className="review-actions">
          {availableDecisions(organization.status).map((decision) => (
            <button
              key={decision}
              className={`button ${decision === "active" ? "primary" : "secondary"}`}
              onClick={() => setDeciding(decision)}
            >
              {organization.status === "suspended" && decision === "active"
                ? "Restore access"
                : decisionCopy[decision].action}
            </button>
          ))}
        </div>
      )}
      <div className="platform-columns">
        <section className="panel">
          <div className="section-title">
            <h2>Registration</h2>
          </div>
          <dl className="platform-facts">
            <div>
              <dt>Owner</dt>
              <dd>{organization.owner_name || "—"}</dd>
            </div>
            <div>
              <dt>Owner email</dt>
              <dd>
                {organization.owner_email || "—"}
                <small>
                  {organization.owner_verified ? "Verified" : "Not verified yet"}
                </small>
              </dd>
            </div>
            <div>
              <dt>Registered</dt>
              <dd>{formatDate(organization.created_at)}</dd>
            </div>
            <div>
              <dt>Active members</dt>
              <dd>
                {organization.active_members}
                <small>
                  {organization.clinicians} clinicians ·{" "}
                  {organization.administrators} administrators
                </small>
              </dd>
            </div>
            {detail.data && (
              <>
                <div>
                  <dt>Departments</dt>
                  <dd>{detail.data.departments}</dd>
                </div>
                <div>
                  <dt>Devices in use</dt>
                  <dd>{detail.data.devices}</dd>
                </div>
                <div>
                  <dt>Open invitations</dt>
                  <dd>{detail.data.pending_invitations}</dd>
                </div>
                <div>
                  <dt>Last 30 days</dt>
                  <dd>
                    {detail.data.exams_30d} examinations
                    <small>{detail.data.recordings_30d} recordings stored</small>
                  </dd>
                </div>
              </>
            )}
          </dl>
          {organization.review_message && (
            <div className="review-current">
              <small>Latest message to the organization</small>
              <p>{organization.review_message}</p>
            </div>
          )}
        </section>
        <section className="panel">
          <div className="section-title">
            <h2>Review history</h2>
          </div>
          {detail.data?.reviews.length ? (
            <ol className="timeline">
              {detail.data.reviews.map((review) => (
                <li
                  key={review.id}
                  className={review.actor_side === "Platform" ? "platform" : ""}
                >
                  <strong>{decisionLabel[review.decision] ?? review.decision}</strong>
                  <small>
                    {review.actor_name}
                    {review.actor_side === "Organization" ? " (organization)" : ""} ·{" "}
                    {dateTime(review.created_at)}
                  </small>
                  {review.message && <p>{review.message}</p>}
                  {review.internal_note && (
                    <p className="internal">Internal note: {review.internal_note}</p>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p className="platform-quiet">No review decisions yet.</p>
          )}
        </section>
        {detail.data && detail.data.tickets.length > 0 && (
          <section className="panel">
            <div className="section-title">
              <h2>Escalated tickets</h2>
            </div>
            <ul className="platform-list">
              {detail.data.tickets.map((ticket) => (
                <li key={ticket.id}>
                  <Link href={`/support/${ticket.id}`}>
                    <div>
                      <strong>{ticket.subject}</strong>
                      <small>
                        {ticket.category} · {formatDate(ticket.created_at)}
                      </small>
                    </div>
                    <Status value={ticket.escalation_status} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {deciding && (
        <ReviewDialog
          organization={organization}
          decision={deciding}
          onClose={() => setDeciding(null)}
        />
      )}
    </>
  );
}

function ReviewDialog({
  organization,
  decision,
  onClose,
}: {
  organization: PlatformOrganization;
  decision: Decision;
  onClose: () => void;
}) {
  const { refresh, notify, setBusy: setShellBusy } = usePlatform();
  const copy = decisionCopy[decision];
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog
      busy={busy}
      title={copy.title}
      subtitle={organization.name}
      onClose={onClose}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setShellBusy(true);
          setError("");
          try {
            await reviewOrganization(organization.id, decision, message, note);
            notify(copy.done);
            refresh();
            onClose();
          } catch (failure) {
            setError(errorMessage(failure, "The decision could not be saved."));
          } finally {
            setBusy(false);
            setShellBusy(false);
          }
        }}
      >
        <div className="form-fields">
          {decision === "active" && !organization.owner_verified && (
            <p className="form-note">
              The owner has not verified their email yet. Approval will be
              refused until they do.
            </p>
          )}
          {decision === "suspended" && (
            <p className="form-note">
              Everyone in {organization.name} loses access until it is restored.
              Their records are kept.
            </p>
          )}
          <label>
            {copy.prompt}
            <textarea
              rows={3}
              maxLength={2000}
              required={copy.needsMessage}
              minLength={copy.needsMessage ? 5 : undefined}
              value={message}
              disabled={busy}
              onChange={(event) => setMessage(event.target.value)}
            />
          </label>
          <label>
            Internal note (platform team only)
            <textarea
              rows={2}
              maxLength={2000}
              value={note}
              disabled={busy}
              placeholder="How you verified the organization"
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <FieldError message={error} />
        </div>
        <div className="dialog-footer">
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className={`button ${decision === "active" || decision === "information_requested" ? "primary" : "danger"}`}
            disabled={busy || (copy.needsMessage && message.trim().length < 5)}
          >
            {busy ? "Saving…" : copy.action}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
