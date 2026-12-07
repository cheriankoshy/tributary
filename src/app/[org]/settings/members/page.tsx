import { headers } from "next/headers";
import { db } from "@/lib/db";
import { getOrgContext } from "@/lib/tenancy";
import { members } from "@/lib/queries";
import { PLANS, formatLimit } from "@/lib/plans";
import { LimitNotice } from "@/components/ui";
import { Submit } from "@/components/submit";
import { changeRole, invite, removeMember, revokeInvite } from "../../_actions/settings";
import { date } from "@/lib/format";

export const metadata = { title: "People & roles" };

const ROLE_HELP: Record<string, string> = {
  OWNER: "Everything, including billing",
  ADMIN: "Manage people, teams and settings",
  MEMBER: "Create and update plans, programs, grants",
  BOARD: "View everything, comment, governance tasks",
  VIEWER: "Read-only",
};

export default async function Members({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ limit?: string; error?: string }> }) {
  const { org: slug } = await params;
  const { limit, error } = await searchParams;
  const { org, user } = await getOrgContext(slug);
  const [people, invites] = await Promise.all([
    members(org.id),
    db.invitation.findMany({ where: { orgId: org.id, acceptedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } }),
  ]);
  const h = await headers();
  const origin = process.env.APP_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const max = PLANS[org.plan].limits.members;
  const errors: Record<string, string> = { email: "Enter a valid email address.", owner: "Only owners can change owner roles.", lastowner: "An organization needs at least one owner." };

  return (
    <div className="space-y-6">
      {limit && <LimitNotice what="seats (including pending invites)" limit={max} slug={slug} />}
      {error && errors[error] && <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{errors[error]}</div>}
      <section className="card p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold">People</h2>
          <span className="text-xs text-stone-500">{people.length + invites.length} of {formatLimit(max)} seats used</span>
        </div>
        <ul className="divide-y divide-stone-100">
          {people.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <div className="min-w-0 flex-1"><div className="font-medium">{p.name}{p.id === user.id && " (you)"}</div><div className="text-xs text-stone-500">{p.email}</div></div>
              <form action={changeRole} className="flex items-center gap-2">
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="userId" value={p.id} />
                <select name="role" defaultValue={p.role} className="input w-32 py-1 text-xs" aria-label="Role">
                  {Object.keys(ROLE_HELP).map((r) => <option key={r} value={r}>{r.charAt(0) + r.slice(1).toLowerCase()}</option>)}
                </select>
                <Submit variant="ghost">Update</Submit>
              </form>
              {p.id !== user.id && (
                <form action={removeMember}><input type="hidden" name="slug" value={slug} /><input type="hidden" name="userId" value={p.id} /><Submit variant="danger">Remove</Submit></form>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="card p-6">
        <h2 className="mb-1 font-semibold">Invite someone</h2>
        <p className="muted mb-4">Invite staff, board members and volunteers. Share the link with them (email delivery is coming soon).</p>
        <form action={invite} className="flex flex-wrap gap-2">
          <input type="hidden" name="slug" value={slug} />
          <input name="email" type="email" className="input flex-1" placeholder="name@example.org" required />
          <select name="role" className="input w-40" defaultValue="MEMBER">{Object.keys(ROLE_HELP).map((r) => <option key={r} value={r}>{r.charAt(0) + r.slice(1).toLowerCase()}</option>)}</select>
          <Submit>Create invite</Submit>
        </form>
        <dl className="mt-4 grid gap-1 text-xs text-stone-500 sm:grid-cols-2">
          {Object.entries(ROLE_HELP).map(([r, d]) => <div key={r}><dt className="inline font-semibold">{r.charAt(0) + r.slice(1).toLowerCase()}:</dt> <dd className="inline">{d}</dd></div>)}
        </dl>
        {invites.length > 0 && (
          <ul className="mt-6 divide-y divide-stone-100 border-t border-stone-200">
            {invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div>{i.email} <span className="text-xs text-stone-500">· {i.role.toLowerCase()} · expires {date(i.expiresAt)}</span></div>
                  <input readOnly className="input mt-1 bg-stone-50 font-mono text-xs" value={`${origin}/invite/${i.token}`} aria-label="Invite link" />
                </div>
                <form action={revokeInvite}><input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={i.id} /><Submit variant="danger">Revoke</Submit></form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
