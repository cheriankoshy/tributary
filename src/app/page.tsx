import Link from "next/link";
import { Wordmark } from "@/components/logo";
import { PLANS } from "@/lib/plans";
import { getCurrentUser } from "@/lib/auth";

const FEATURES = [
  { title: "A strategy everyone can see", body: "Turn your strategic plan into priorities, objectives and key results that connect every team's work to the mission." },
  { title: "Outcomes, not just outputs", body: "Build a logic model for each program and track outputs, outcomes and long-term impact side by side." },
  { title: "Grants that tie to goals", body: "Track funders, applications, awards and every report deadline, then show funders exactly what their money moved." },
  { title: "A board that's actually informed", body: "Give board members a read-only portal with live progress, governance tasks and space to discuss the plan." },
  { title: "Work across departments", body: "Programs, development and operations share one board of tasks, each linked to the objective it advances." },
  { title: "Templates built for mission work", body: "Start from OKR templates for reach, outcomes, funding diversity, governance, volunteers and capacity." },
];

export default async function Landing() {
  const user = await getCurrentUser();
  return (
    <div className="min-h-screen bg-stone-50">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Wordmark />
        <nav className="flex items-center gap-2 text-sm">
          <a href="#pricing" className="btn-ghost">Pricing</a>
          {user ? (
            <Link href="/home" className="btn-primary">Open app</Link>
          ) : (
            <>
              <Link href="/login" className="btn-ghost">Log in</Link>
              <Link href="/signup" className="btn-primary">Start free</Link>
            </>
          )}
        </nav>
      </header>

      <section className="mx-auto max-w-6xl px-6 pb-20 pt-12 md:pt-20">
        <div className="max-w-3xl">
          <p className="mb-4 inline-block rounded-full bg-brand-100 px-3 py-1 text-xs font-semibold text-brand-800">Strategy & impact for nonprofits</p>
          <h1 className="text-4xl font-semibold leading-tight text-stone-900 md:text-6xl">
            Every effort flows <span className="text-brand-600">to your mission.</span>
          </h1>
          <p className="mt-6 text-lg text-stone-600">
            Tributary connects your strategic plan, programs, grants and board in one place, so your whole organization can see what&apos;s working and prove the change you make.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className="btn-primary px-5 py-3 text-base">Create your free workspace</Link>
            <a href="#features" className="btn-secondary px-5 py-3 text-base">See how it works</a>
          </div>
          <p className="mt-3 text-sm text-stone-500">Free forever for organizations of up to 5 people.</p>
        </div>
      </section>

      <section id="features" className="border-y border-stone-200 bg-white py-20">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 md:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title}>
              <div className="mb-3 h-1 w-10 rounded bg-brand-500" />
              <h3 className="text-lg font-semibold">{f.title}</h3>
              <p className="mt-2 text-stone-600">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="pricing" className="mx-auto max-w-6xl px-6 py-20">
        <h2 className="text-3xl font-semibold">Priced for nonprofits of every size</h2>
        <p className="mt-2 text-stone-600">Start free. Upgrade when your team grows. Prices are per organization, not per seat.</p>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {Object.values(PLANS).map((p) => (
            <div key={p.tier} className={`card flex flex-col p-6 ${p.tier === "GROWTH" ? "ring-2 ring-brand-500" : ""}`}>
              <h3 className="text-lg font-semibold">{p.name}</h3>
              <p className="mt-1 text-sm text-stone-500">{p.blurb}</p>
              <div className="mt-4 text-4xl font-semibold">
                {p.price === 0 ? "Free" : `$${p.price}`}
                {p.price > 0 && <span className="text-base font-normal text-stone-500">/mo</span>}
              </div>
              <ul className="mt-6 flex-1 space-y-2 text-sm text-stone-700">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2"><span className="text-brand-600">✓</span>{f}</li>
                ))}
              </ul>
              <Link href="/signup" className={`${p.tier === "GROWTH" ? "btn-primary" : "btn-secondary"} mt-6`}>
                {p.price === 0 ? "Start free" : "Start free, upgrade anytime"}
              </Link>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-stone-200 py-8 text-center text-sm text-stone-500">© {new Date().getFullYear()} Tributary</footer>
    </div>
  );
}
