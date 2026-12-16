import type { MetadataRoute } from "next";
import { appManifest } from "@heartbeat/shared/lib/app-manifest";

export default function manifest(): MetadataRoute.Manifest {
  return appManifest({
    name: "HeartBeat Clinician",
    shortName: "Clinician",
    description: "Examine patients, record heart and lung sounds and sign reports.",
  });
}
