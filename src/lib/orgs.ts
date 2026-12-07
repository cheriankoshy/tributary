import "server-only";
import { db } from "./db";
import { slugify } from "./format";

const RESERVED = new Set(["login", "signup", "logout", "home", "invite", "api", "pricing", "about", "privacy", "terms", "_next", "static", "admin", "app"]);

export async function uniqueSlug(base: string) {
  let root = slugify(base);
  if (RESERVED.has(root)) root = `${root}-org`;
  let slug = root;
  for (let i = 2; await db.organization.findUnique({ where: { slug } }); i++) slug = `${root}-${i}`;
  return slug;
}
