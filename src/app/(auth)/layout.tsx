import Link from "next/link";
import { Wordmark } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-brand-50 to-stone-50 px-4 py-12">
      <Link href="/" className="mb-8"><Wordmark /></Link>
      <div className="card w-full max-w-md p-8">{children}</div>
    </div>
  );
}
