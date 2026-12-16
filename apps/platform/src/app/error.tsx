"use client";
import { PageError } from "@heartbeat/shared/components/page-error";
export default function ErrorPage({ retry }: { retry: () => void }) {
  return <PageError reset={retry} />;
}
