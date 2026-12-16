"use client";
import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Plus, Search, Send } from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { Dialog, Empty, Status } from "@heartbeat/shared/components/ui";
import { ReferralForm } from "@heartbeat/shared/components/forms/referral-form";
import { formatDate } from "@heartbeat/shared/lib/model";

export default function ReferralsPage() {
  const {
    referrals,
    exams,
    patientForExam,
    members,
    snapshot,
    policy,
    modalBusy,
  } = useWorkspace();
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState("Sent");
  const [query, setQuery] = useState("");
  const visible = referrals.filter(
    (referral) =>
      (tab === "Sent"
        ? referral.created_by === snapshot.user_id
        : referral.recipient_id === snapshot.user_id) &&
      `${exams.some((exam) => exam.id === referral.exam_id) ? patientForExam(exams.find((exam) => exam.id === referral.exam_id)!)?.full_name || "" : ""} ${referral.reason}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <PageHeading
        title="Referrals & specialist review"
        description="Send signed examinations to colleagues for review."
        action="none"
      >
        <button
          className="button primary"
          disabled={policy?.allow_internal_referrals === false}
          onClick={() => setCreating(true)}
        >
          <Plus size={17} />
          New referral
        </button>
      </PageHeading>
      <section className="panel">
        <div className="list-toolbar">
          <div className="tabs">
            {["Sent", "Received"].map((value) => (
              <button
                className={tab === value ? "active" : ""}
                key={value}
                onClick={() => setTab(value)}
              >
                {value}
                <span className="tab-count">
                  {
                    referrals.filter((item) =>
                      value === "Sent"
                        ? item.created_by === snapshot.user_id
                        : item.recipient_id === snapshot.user_id,
                    ).length
                  }
                </span>
              </button>
            ))}
          </div>
          <div className="search-field compact-search">
            <Search size={16} />
            <input
              aria-label="Search referrals"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find a referral…"
            />
          </div>
        </div>
        {!visible.length ? (
          <Empty
            title={
              tab === "Sent"
                ? "A second perspective, when you need it"
                : "Your review requests will appear here"
            }
          >
            {tab === "Sent"
              ? "Refer a signed examination to another clinician in your organization."
              : "A clinician in your workspace can send you a signed examination for review."}
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Patient / examination</th>
                  <th>{tab === "Sent" ? "Sent to" : "From"}</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visible.map((referral) => {
                  const exam = exams.find(
                    (item) => item.id === referral.exam_id,
                  );
                  const clinician = members.find(
                    (member) =>
                      member.user_id ===
                      (tab === "Sent"
                        ? referral.recipient_id
                        : referral.created_by),
                  );
                  return (
                    <tr key={referral.id}>
                      <td>
                        <strong>
                          {exam
                            ? patientForExam(exam)?.full_name
                            : "Examination"}
                        </strong>
                        <small className="table-subline">{exam?.mode}</small>
                      </td>
                      <td>{clinician?.display_name || "Clinician"}</td>
                      <td>
                        <Status value={referral.priority} />
                      </td>
                      <td>
                        <Status value={referral.status} />
                      </td>
                      <td>{formatDate(referral.created_at)}</td>
                      <td>
                        <Link
                          className="text-button"
                          href={`/referrals/${referral.id}`}
                        >
                          Open
                          <ChevronRight size={16} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {policy?.allow_internal_referrals === false && (
        <div className="context-note">
          <Send size={18} />
          <p>
            New internal referrals are disabled by organization policy. Existing
            referral history remains available.
          </p>
        </div>
      )}
      {creating && (
        <Dialog
          busy={modalBusy}
          title="Create a clinical referral"
          subtitle="Choose the examination and the clinician who should review it."
          onClose={() => setCreating(false)}
        >
          <ReferralForm onClose={() => setCreating(false)} />
        </Dialog>
      )}
    </>
  );
}
