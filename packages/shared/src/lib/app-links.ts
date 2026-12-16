import type { Role } from "./model";
export function applicationUrl(area: "clinician" | "organization") {
  const value =
    area === "organization"
      ? process.env.NEXT_PUBLIC_ORGANIZATION_URL
      : process.env.NEXT_PUBLIC_CLINICIAN_URL;
  if (!value)
    throw new Error(`The ${area} application address has not been configured.`);
  const url = new URL(value);
  if (
    url.protocol !== "https:" &&
    !["localhost", "127.0.0.1"].includes(url.hostname)
  )
    throw new Error("Application addresses must use HTTPS.");
  return url.origin;
}
export function invitationUrl(id: string, role: Role) {
  const url = new URL(
    applicationUrl(role === "admin" ? "organization" : "clinician"),
  );
  url.searchParams.set("invitation", id);
  return url.toString();
}
