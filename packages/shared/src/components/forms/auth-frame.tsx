import type { ReactNode } from "react";
import { HeartPulse } from "lucide-react";

export function AuthFrame({
  title,
  description,
  eyebrow,
  children,
}: {
  title: string;
  description: string;
  eyebrow: string;
  children: ReactNode;
}) {
  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand">
          <span className="brand-mark" aria-hidden="true">
            <HeartPulse size={24} strokeWidth={1.8} />
          </span>
          <div>
            <strong>HeartBeat Listener</strong>
            <span>Heart & lung care</span>
          </div>
        </div>
        <header className="auth-intro">
          <p className="eyebrow">{eyebrow}</p>
          <h1 id="auth-title">{title}</h1>
          <p>{description}</p>
        </header>
        {children}
      </section>
    </main>
  );
}
