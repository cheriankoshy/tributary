import { SignupForm } from "../forms";
import { db } from "@/lib/db";
export const metadata = { title: "Sign up" };
export default async function Page({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const { invite } = await searchParams;
  const inv = invite ? await db.invitation.findUnique({ where: { token: invite }, include: { org: true } }) : null;
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Start planning for impact</h1>
      <p className="muted mb-6">Set up your organization in under a minute.</p>
      <SignupForm invite={inv?.token} email={inv?.email} orgName={inv?.org.name} />
    </>
  );
}
