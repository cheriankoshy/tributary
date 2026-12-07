import { redirect } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { Wordmark } from "@/components/logo";
import { PLANS } from "@/lib/plans";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inv = await db.invitation.findUnique({ where: { token }, include: { org: { include: { _count: { select: { memberships: true } } } } } });
  const user = await getCurrentUser();

  let problem: string | null = null;
  if (!inv) problem = "This invitation link isn't valid.";
  else if (inv.acceptedAt) problem = "This invitation has already been used.";
  else if (inv.expiresAt < new Date()) problem = "This invitation has expired. Ask for a new one.";
  else if (user && user.email.toLowerCase() !== inv.email.toLowerCase()) problem = `This invitation was sent to ${inv.email}. Log in with that email to accept it.`;
  else if (inv.org._count.memberships >= PLANS[inv.org.plan].limits.members) problem = "This organization has no free seats on its current plan. Ask an admin to upgrade.";

  if (!problem && inv && !user) redirect(`/signup?invite=${token}`);

  if (!problem && inv && user) {
    await db.$transaction([
      db.membership.upsert({
        where: { userId_orgId: { userId: user.id, orgId: inv.orgId } },
        update: {},
        create: { userId: user.id, orgId: inv.orgId, role: inv.role },
      }),
      db.invitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } }),
      db.activity.create({ data: { orgId: inv.orgId, userId: user.id, summary: `${user.name} joined the organization` } }),
    ]);
    redirect(`/${inv.org.slug}`);
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-6 text-center">
      <Wordmark />
      <p className="max-w-md text-stone-700">{problem}</p>
      <Link className="btn-secondary" href="/home">Go to my organizations</Link>
    </div>
  );
}
