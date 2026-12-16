"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X, Heart, Wind, AudioLines, ChevronRight, Inbox } from "lucide-react";
import type { ExamMode } from "../lib/model";

export function ModeIcon({
  mode,
  size = 17,
}: {
  mode: ExamMode;
  size?: number;
}) {
  if (mode === "Heart") return <Heart size={size} />;
  if (mode === "Lungs") return <Wind size={size} />;
  return <AudioLines size={size} />;
}

export function Status({ value }: { value: string }) {
  const kind = ["Signed", "active", "owner", "Released", "Resolved"].includes(
    value,
  )
    ? "green"
    : [
          "Ready for review",
          "pending",
          "information_requested",
          "Escalated",
          "Investigating",
          "Major",
        ].includes(value)
      ? "amber"
      : ["revoked", "inactive"].includes(value)
        ? "muted"
        : ["suspended", "rejected", "Critical", "Rolled back"].includes(value)
          ? "red"
          : "neutral";
  const label = value.replace(/_/g, " ");
  return (
    <span className={`status ${kind}`}>
      <span />
      {label[0].toUpperCase() + label.slice(1)}
    </span>
  );
}

export function Empty({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Inbox size={25} strokeWidth={1.6} aria-hidden="true" />
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

export function Dialog({
  title,
  subtitle,
  children,
  onClose,
  busy = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
}) {
  const element = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const dialog = element.current;
    const previous = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = "";
      previous?.focus();
    };
  }, []);

  return (
    <dialog
      ref={element}
      className="dialog"
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close.current();
      }}
      onClick={(event) => {
        if (event.target === element.current && !busy) close.current();
      }}
    >
      <div className="dialog-inner">
        <div className="dialog-heading">
          <div>
            <h2 id="dialog-title">{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            className="icon-button"
            aria-label="Close dialog"
            onClick={onClose}
            disabled={busy}
          >
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function SectionTitle({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="section-title">
      <h2>{title}</h2>
      {action && (
        <button className="text-button" onClick={onAction}>
          {action}
          <ChevronRight size={16} />
        </button>
      )}
    </div>
  );
}

export function Waveform({
  className = "",
  running = false,
}: {
  className?: string;
  running?: boolean;
}) {
  return (
    <div
      className={`waveform ${className} ${running ? "running" : ""}`}
      aria-hidden="true"
    >
      {Array.from({ length: 64 }, (_, index) => {
        const pulse = index % 16;
        const amplitude =
          pulse === 6
            ? 85
            : pulse === 7
              ? 37
              : pulse === 8
                ? 59
                : pulse === 5
                  ? 27
                  : 5 + ((index * 7) % 13);
        return (
          <span
            key={index}
            style={{
              height: `${amplitude}%`,
              animationDelay: `${index * 18}ms`,
            }}
          />
        );
      })}
    </div>
  );
}
