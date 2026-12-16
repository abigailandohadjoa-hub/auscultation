"use client";
import Link from "next/link";
import {
  ChevronLeft,
  FileQuestion,
  LifeBuoy,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";

export function PageError({ reset }: { reset: () => void }) {
  return (
    <section className="panel page-fallback" aria-labelledby="page-error-title">
      <div className="feedback-icon warning">
        <TriangleAlert size={28} aria-hidden="true" />
      </div>
      <p className="eyebrow">Page unavailable</p>
      <h1 id="page-error-title">We couldn’t load this page</h1>
      <p>
        Try again. If the problem continues, return to the overview or contact
        your organization administrator.
      </p>
      <div className="feedback-actions">
        <button type="button" className="button primary" onClick={reset}>
          <RefreshCw size={17} aria-hidden="true" />
          Try again
        </button>
        <Link className="button secondary" href="/">
          <ChevronLeft size={17} aria-hidden="true" />
          Back to overview
        </Link>
      </div>
      <Link className="text-button feedback-support" href="/support">
        <LifeBuoy size={17} aria-hidden="true" />
        Get help
      </Link>
    </section>
  );
}

export function PageNotFound() {
  return (
    <section className="panel page-fallback" aria-labelledby="not-found-title">
      <div className="feedback-icon">
        <FileQuestion size={28} aria-hidden="true" />
      </div>
      <p className="eyebrow">404 · Page not found</p>
      <h1 id="not-found-title">This page isn’t available</h1>
      <p>
        The link may have changed or the page may have been removed. Return to
        the overview to continue.
      </p>
      <div className="feedback-actions">
        <Link className="button primary" href="/">
          <ChevronLeft size={17} aria-hidden="true" />
          Back to overview
        </Link>
        <Link className="button secondary" href="/support">
          Get help
        </Link>
      </div>
    </section>
  );
}
