import type { ReactNode } from "react";

export function Loading({ label = "Φόρτωση" }: { label?: string }) {
  return (
    <p className="container loading" role="status">
      {label}…
    </p>
  );
}

export function ErrorMessage({ error }: { error: Error }) {
  return (
    <div className="container">
      <p className="notice error" role="alert">
        {error.message}
      </p>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children}
    </div>
  );
}
