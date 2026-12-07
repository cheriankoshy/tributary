"use client";
import { useFormStatus } from "react-dom";
import clsx from "clsx";

export function Submit({ children, className, variant = "primary" }: { children: React.ReactNode; className?: string; variant?: "primary" | "secondary" | "danger" | "ghost" }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={clsx(`btn-${variant}`, className)}>
      {pending ? "Saving…" : children}
    </button>
  );
}
