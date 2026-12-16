// The Browse sections, grouped by purpose. Shared by the Browse page and the
// sidebar so both list the same sections in the same order.
import type { Area, Member, Organization } from "../lib/model";

// One colour per section. Each is defined in
// tokens.css and passes 3:1 contrast against white as a graphic.
export type BrowseTint =
  | "green"
  | "teal"
  | "blue"
  | "indigo"
  | "plum"
  | "rose"
  | "coral"
  | "amber";
export type BrowseCard = { id: string; description: string; tint: BrowseTint };
export type BrowseGroup = { title: string; cards: BrowseCard[] };

export const browseGroups: Record<Area, BrowseGroup[]> = {
  organization: [
    {
      title: "People",
      cards: [
        {
          id: "team",
          description: "Everyone in your organization, their roles and access.",
          tint: "blue",
        },
        {
          id: "invitations",
          description: "Invitations waiting to be accepted.",
          tint: "coral",
        },
        {
          id: "departments",
          description: "How your team is organized.",
          tint: "teal",
        },
        {
          id: "access",
          description: "Requests to open patients, and emergency access to review.",
          tint: "plum",
        },
      ],
    },
    {
      title: "Oversight",
      cards: [
        {
          id: "policies",
          description: "Recording, collaboration and record handling.",
          tint: "indigo",
        },
        {
          id: "analytics",
          description:
            "How your organization uses heart and lung examinations.",
          tint: "green",
        },
        {
          id: "activity",
          description: "Changes made across your organization.",
          tint: "amber",
        },
      ],
    },
    {
      title: "Equipment",
      cards: [
        {
          id: "devices",
          description: "Every stethoscope, its assignment and service status.",
          tint: "rose",
        },
      ],
    },
  ],
  clinician: [
    {
      title: "Clinical",
      cards: [
        {
          id: "patients",
          description: "Patient records in this workspace.",
          tint: "blue",
        },
        {
          id: "examinations",
          description: "Heart and lung examinations, drafts and sign-offs.",
          tint: "green",
        },
        {
          id: "recordings",
          description:
            "Site-labeled heart and lung audio from your examinations.",
          tint: "plum",
        },
        {
          id: "referrals",
          description: "Signed examinations sent to colleagues for review.",
          tint: "coral",
        },
        {
          id: "access",
          description: "Ask to open a patient outside your access.",
          tint: "teal",
        },
      ],
    },
    {
      title: "Recording",
      cards: [
        {
          id: "sync",
          description: "Saved audio and incomplete uploads.",
          tint: "amber",
        },
        {
          id: "devices",
          description: "Test and choose your stethoscope or microphone.",
          tint: "rose",
        },
      ],
    },
    {
      title: "Leadership",
      cards: [
        {
          id: "department",
          description: "Your department’s staff, devices and workload.",
          tint: "indigo",
        },
      ],
    },
  ],
};

/**
 * Browse groups for this member: "My department" appears only for heads, and
 * patient access only in organizations (a practice has one clinician).
 */
export function browseGroupsFor(
  area: Area,
  member: Pick<Member, "department_head"> | undefined,
  kind?: Organization["kind"],
) {
  return browseGroups[area]
    .map((group) => ({
      ...group,
      cards: group.cards.filter(
        (card) =>
          (card.id !== "department" || !!member?.department_head) &&
          (card.id !== "access" || kind === "hospital"),
      ),
    }))
    .filter((group) => group.cards.length);
}
