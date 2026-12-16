import type { MetadataRoute } from "next";

// What a phone, tablet or computer uses when the app is installed from the browser
// ("Add to Home Screen" or "Install app"): its name, icon and full-screen window.
export function appManifest({
  name,
  shortName,
  description,
}: {
  name: string;
  shortName: string;
  description: string;
}): MetadataRoute.Manifest {
  return {
    name,
    short_name: shortName,
    description,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    categories: ["medical", "health"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}

/** Home-screen title and status bar for iPhone and iPad. */
export function appleWebApp(title: string) {
  return { capable: true, title, statusBarStyle: "default" as const };
}
