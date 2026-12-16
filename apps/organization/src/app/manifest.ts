import type { MetadataRoute } from "next";
import { appManifest } from "@heartbeat/shared/lib/app-manifest";

export default function manifest(): MetadataRoute.Manifest {
  return appManifest({
    name: "HeartBeat Organization",
    shortName: "Organization",
    description: "Manage your team, departments, stethoscopes and patient access.",
  });
}
