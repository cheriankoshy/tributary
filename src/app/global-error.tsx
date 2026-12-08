"use client";
import { useEffect } from "react";

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  const stale = /Server Action|older or newer deployment|ChunkLoadError|Loading chunk/i.test(error.message);
  useEffect(() => {
    if (stale && !sessionStorage.getItem("tributary-reloaded")) {
      sessionStorage.setItem("tributary-reloaded", "1");
      window.location.reload();
    }
  }, [stale]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, background: "#fafaf9" }}>
        <div style={{ textAlign: "center", maxWidth: 420, padding: 24 }}>
          <h2>{stale ? "Tributary was just updated" : "Something went wrong"}</h2>
          <p style={{ color: "#57534e" }}>{stale ? "Reload to get the latest version. Your work is saved." : "Your saved work is safe. Reload and try again."}</p>
          <button onClick={() => window.location.reload()} style={{ padding: "8px 16px", borderRadius: 8, border: 0, background: "#0f766e", color: "white", cursor: "pointer" }}>Reload</button>
        </div>
      </body>
    </html>
  );
}
