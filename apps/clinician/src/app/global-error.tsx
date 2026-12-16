"use client";
import "@heartbeat/shared/styles.css";
import { PageError } from "@heartbeat/shared/components/page-error";

export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <main className="standalone-feedback">
          <PageError reset={retry} />
        </main>
      </body>
    </html>
  );
}
