export function Logo({ className = "h-7 w-7" }: { className?: string }) {
  // Original mark: three tributaries joining into one stream.
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-brand-600" />
      <path d="M7 7c3 4 5 6 9 9M25 7c-3 4-5 6-9 9M16 6v10M16 16v10" stroke="white" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <circle cx="16" cy="26" r="2.2" className="fill-ember-500" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2 font-semibold text-stone-900">
      <Logo />
      <span className="text-lg">Tributary</span>
    </span>
  );
}
