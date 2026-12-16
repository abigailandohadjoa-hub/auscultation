import type { MetadataRoute } from "next";
import { appManifest } from "@heartbeat/shared/lib/app-manifest";

export default function manifest(): MetadataRoute.Manifest {
  return appManifest({
    name: "HeartBeat Platform",
    shortName: "Platform",
    description: "Review organizations, support, incidents and releases.",
  });
}
