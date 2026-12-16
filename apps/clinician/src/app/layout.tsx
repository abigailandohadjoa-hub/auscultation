import type { Metadata, Viewport } from "next";
import { appleWebApp } from "@heartbeat/shared/lib/app-manifest";
import "@heartbeat/shared/styles.css";
import { WorkspaceLayout } from "@heartbeat/shared";

export const metadata: Metadata = {
  title: "HeartBeat Listener · Clinician",
  description: "Heart and lung care workspace",
  appleWebApp: appleWebApp("Clinician"),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#ffffff",
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <WorkspaceLayout area="clinician">{children}</WorkspaceLayout>
      </body>
    </html>
  );
}
