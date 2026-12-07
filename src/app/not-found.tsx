import Link from "next/link";
export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <h1 className="text-2xl font-semibold">Not found</h1>
      <p className="muted">That page doesn&apos;t exist, or you don&apos;t have access to it.</p>
      <Link href="/home" className="btn-secondary">Go home</Link>
    </div>
  );
}
