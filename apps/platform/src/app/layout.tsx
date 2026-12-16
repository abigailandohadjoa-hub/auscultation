import type { Metadata, Viewport } from "next";
import { appleWebApp } from "@heartbeat/shared/lib/app-manifest";
import "@heartbeat/shared/styles.css";
import "./platform.css";
import { PlatformLayout } from "../components/platform-layout";

export const metadata: Metadata = {
  title: "HeartBeat Listener · Platform",
  description: "Platform management for the HeartBeat team",
  robots: { index: false, follow: false },
  appleWebApp: appleWebApp("Platform"),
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
        <PlatformLayout>{children}</PlatformLayout>
      </body>
    </html>
  );
}
