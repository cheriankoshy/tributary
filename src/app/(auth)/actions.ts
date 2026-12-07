"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession, destroySession, hashPassword, verifyPassword } from "@/lib/auth";
import { uniqueSlug } from "@/lib/orgs";

export type FormState = { error?: string } | undefined;

const signupSchema = z.object({
  name: z.string().trim().min(1, "Your name is required").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(8, "Use at least 8 characters").max(200),
  orgName: z.string().trim().max(120).optional(),
  invite: z.string().optional(),
});

export async function signup(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = signupSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, email, password, orgName, invite } = parsed.data;
  if (!invite && !orgName) return { error: "Organization name is required" };
  if (await db.user.findUnique({ where: { email } })) return { error: "An account with that email already exists. Log in instead." };

  const user = await db.user.create({ data: { name, email, passwordHash: await hashPassword(password) } });
  await createSession(user.id);

  if (invite) redirect(`/invite/${encodeURIComponent(invite)}`);

  const org = await db.organization.create({
    data: {
      name: orgName!,
      slug: await uniqueSlug(orgName!),
      memberships: { create: { userId: user.id, role: "OWNER" } },
      teams: { create: [{ name: "Programs", color: "#2b978c" }, { name: "Development", color: "#e0793a" }, { name: "Operations", color: "#6366f1" }] },
    },
  });
  redirect(`/${org.slug}/welcome`);
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
  next: z.string().optional(),
});

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: "Enter your email and password" };
  const user = await db.user.findUnique({ where: { email: parsed.data.email } });
  if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) return { error: "That email and password don't match" };
  await createSession(user.id);
  const next = parsed.data.next;
  redirect(next && next.startsWith("/") && !next.startsWith("//") ? next : "/home");
}

export async function logout() {
  await destroySession();
  redirect("/");
}
