import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Tributary — strategy & impact for nonprofits", template: "%s · Tributary" },
  description: "Plan your strategy, track OKRs and program outcomes, manage grants, and keep your board in the loop. Free for small nonprofits.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
