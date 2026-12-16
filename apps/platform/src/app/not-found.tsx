import Link from "next/link";
export default function NotFound() {
  return (
    <section className="panel">
      <div className="empty">
        <h3>This page doesn’t exist</h3>
        <p>Choose a section from Browse.</p>
        <Link className="button secondary" href="/browse">
          Open Browse
        </Link>
      </div>
    </section>
  );
}
