// Builds each app's home-screen and browser icons from packages/shared/assets.
// Run after changing the artwork: node scripts/generate-icons.mjs
import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const assets = new URL("../packages/shared/assets/", import.meta.url);
for (const app of ["clinician", "organization", "platform"]) {
  const publicDir = new URL(`../apps/${app}/public/`, import.meta.url);
  const appDir = new URL(`../apps/${app}/src/app/`, import.meta.url);
  await mkdir(publicDir, { recursive: true });
  for (const size of [192, 512])
    await sharp(fileURLToPath(new URL("app-icon.svg", assets)), { density: 300 })
      .resize(size, size).png().toFile(fileURLToPath(new URL(`icon-${size}.png`, publicDir)));
  await sharp(fileURLToPath(new URL("app-icon-maskable.svg", assets)), { density: 300 })
    .resize(512, 512).png().toFile(fileURLToPath(new URL("icon-maskable-512.png", publicDir)));
  // iOS ignores transparency and rounds the corners itself: use the full-bleed square.
  await sharp(fileURLToPath(new URL("app-icon-maskable.svg", assets)), { density: 300 })
    .resize(180, 180).png().toFile(fileURLToPath(new URL("apple-icon.png", appDir)));
  await copyFile(new URL("app-icon.svg", assets), new URL("icon.svg", appDir));
}
console.log("Icons written for clinician, organization and platform.");
