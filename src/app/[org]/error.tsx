"use client";
import { useEffect } from "react";

export default function OrgError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const stale = /Server Action|older or newer deployment|ChunkLoadError|Loading chunk/i.test(error.message);
  useEffect(() => {
    // After an app update, an open tab can point at code that no longer exists. A reload fixes it.
    if (stale && !sessionStorage.getItem("tributary-reloaded")) {
      sessionStorage.setItem("tributary-reloaded", "1");
      window.location.reload();
    }
  }, [stale]);
  return (
    <div className="card mx-auto mt-10 max-w-lg p-6 text-center">
      <h2 className="text-lg font-semibold">{stale ? "Tributary was just updated" : "Something went wrong"}</h2>
      <p className="muted mt-2">{stale ? "Reload the page to get the latest version. Your work is saved." : "That didn't work. Your saved work is safe. Try again, and if it keeps happening let us know."}</p>
      <div className="mt-4 flex justify-center gap-2">
        <button className="btn-primary" onClick={() => (stale ? window.location.reload() : reset())}>{stale ? "Reload" : "Try again"}</button>
      </div>
      {error.digest && <p className="mt-3 text-xs text-stone-400">Reference {error.digest}</p>}
    </div>
  );
}
