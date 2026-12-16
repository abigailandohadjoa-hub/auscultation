"use client";

import { createContext, useContext } from "react";
import type {
  Area,
  Examination,
  Invitation,
  Member,
  Organization,
  Patient,
  Recording,
  Snapshot,
  Department,
  Device,
  Referral,
  SupportTicket,
  SupportTicketEvent,
  WorkspaceActivity,
  WorkspacePolicy,
} from "../lib/model";

export type WorkspaceModal =
  | { type: "register-workspace" }
  | { type: "patient" }
  | { type: "new-exam"; patientId?: string }
  | { type: "exam"; id: string }
  | { type: "patient-detail"; id: string }
  | { type: "invite" }
  | { type: "help" }
  | { type: "activity" }
  | { type: "profile" }
  | null;

export interface WorkspaceContextValue {
  snapshot: Snapshot;
  area: Area;
  workspace: Organization;
  membership: Member | undefined;
  patients: Patient[];
  exams: Examination[];
  recordings: Recording[];
  members: Member[];
  invitations: Invitation[];
  activeInvitations: Invitation[];
  departments: Department[];
  devices: Device[];
  referrals: Referral[];
  tickets: SupportTicket[];
  ticketEvents: SupportTicketEvent[];
  activities: WorkspaceActivity[];
  policy: WorkspacePolicy | undefined;
  canAdmin: boolean;
  canPractice: boolean;
  online: boolean;
  modal: WorkspaceModal;
  modalBusy: boolean;
  setModalBusy: (busy: boolean) => void;
  openModal: (modal: WorkspaceModal) => void;
  closeModal: () => void;
  switchWorkspace: (id: string) => void;
  reload: () => Promise<void>;
  notify: (message: string) => void;
  patientForExam: (exam: Examination) => Patient | undefined;
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(
  null,
);

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value)
    throw new Error("This page must be rendered inside a workspace layout.");
  return value;
}
