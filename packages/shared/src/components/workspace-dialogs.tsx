"use client";
import { useRouter } from "next/navigation";
import { useWorkspace } from "./workspace-context";
import { Dialog, Empty, ModeIcon } from "./ui";
import { PatientForm } from "./forms/patient-form";
import { NewExamForm } from "./forms/new-exam-form";
import { WorkspaceRegistrationForm } from "./forms/workspace-registration-form";
import { InvitationForm } from "./forms/invitation-form";
import { ProfileSheet } from "./profile-sheet";
import { Mail } from "lucide-react";
import { formatDate } from "../lib/model";

export function WorkspaceDialogs() {
  const router = useRouter();
  const {
    snapshot,
    workspace,
    switchWorkspace,
    exams,
    patients,
    members,
    invitations,
    modal,
    modalBusy,
    setModalBusy,
    closeModal,
    openModal: setModal,
    canAdmin,
    patientForExam,
    reload,
    area,
  } = useWorkspace();
  const isOrganization = area === "organization";
  return (
    <>
      {modal?.type === "register-workspace" && (
        <Dialog
          title="Register a workspace"
          subtitle="Create a separate home for your clinical practice or organization."
          onClose={closeModal}
          busy={modalBusy}
        >
          <WorkspaceRegistrationForm
            onBusyChange={setModalBusy}
            onClose={closeModal}
            onCreated={async (id) => {
              await reload();
              closeModal();
              switchWorkspace(id);
              router.push("/");
            }}
          />
        </Dialog>
      )}
      {modal?.type === "patient" && (
        <Dialog
          title="Add a patient"
          subtitle="Start a patient record in your current workspace."
          onClose={closeModal}
          busy={modalBusy}
        >
          <PatientForm
            workspace={workspace}
            onSaved={reload}
            onClose={closeModal}
          />
        </Dialog>
      )}
      {modal?.type === "new-exam" && (
        <Dialog
          title="New examination"
          subtitle={workspace.name}
          onClose={closeModal}
          busy={modalBusy}
        >
          <NewExamForm
            snapshot={snapshot}
            workspace={workspace}
            patientId={modal.patientId}
            onClose={closeModal}
            onCreated={async (id) => {
              await reload();
              closeModal();
              router.push(`/examinations/${id}`);
            }}
          />
        </Dialog>
      )}
      {modal?.type === "invite" && canAdmin && (
        <Dialog
          title="Invite a team member"
          subtitle={workspace.name}
          onClose={closeModal}
          busy={modalBusy}
        >
          <InvitationForm
            workspace={workspace}
            existing={members}
            onSaved={reload}
            onClose={closeModal}
          />
        </Dialog>
      )}
      {modal?.type === "profile" && <ProfileSheet onClose={closeModal} />}
      {modal?.type === "activity" && (
        <Dialog
          title={isOrganization ? "Organization activity" : "Recent activity"}
          subtitle={workspace.name}
          onClose={closeModal}
          busy={modalBusy}
        >
          <div className="help-content">
            {isOrganization ? (
              invitations.length ? (
                invitations.map((invite) => (
                  <div className="activity-entry" key={invite.id}>
                    <Mail size={18} />
                    <div>
                      <strong>{invite.email}</strong>
                      <p>
                        Invitation {invite.status} ·{" "}
                        {formatDate(invite.created_at)}
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <Empty title="No invitations yet">
                  Invitation activity will appear here.
                </Empty>
              )
            ) : exams.length ? (
              exams.slice(0, 8).map((exam) => (
                <div className="activity-entry" key={exam.id}>
                  <ModeIcon mode={exam.mode} />
                  <div>
                    <strong>
                      {patientForExam(exam)?.full_name} · {exam.mode}
                    </strong>
                    <p>
                      {exam.status} · {formatDate(exam.created_at)}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <Empty title="Your activity starts here">
                Create an examination to begin.
              </Empty>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
