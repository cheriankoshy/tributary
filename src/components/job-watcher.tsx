"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** Shows background progress and refreshes the page until the job finishes. */
export function JobWatcher({ label, startedAt }: { label: string; startedAt: string | null }) {
  const router = useRouter();
  const [secs, setSecs] = useState(() => (startedAt ? Math.max(0, Math.round((Date.now() - new Date(startedAt).getTime()) / 1000)) : 0));
  useEffect(() => {
    const tick = setInterval(() => setSecs((s) => s + 1), 1000);
    const poll = setInterval(() => router.refresh(), 4000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [router]);
  return (
    <div className="flex items-center gap-3 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-700 border-t-transparent" aria-hidden />
      <span>
        <span className="font-medium">{label}…</span> This usually takes one to three minutes. You can leave this page and come back.
        <span className="ml-2 tabular-nums text-brand-700">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}</span>
      </span>
    </div>
  );
}
