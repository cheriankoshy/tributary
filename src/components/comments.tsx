import { db } from "@/lib/db";
import { addComment } from "@/app/[org]/_actions/objectives";
import { Submit } from "./submit";
import { date } from "@/lib/format";

export async function Comments({ slug, orgId, entityType, entityId, back, canComment, title = "Discussion" }: {
  slug: string; orgId: string; entityType: string; entityId: string; back: string; canComment: boolean; title?: string;
}) {
  const comments = await db.comment.findMany({ where: { orgId, entityType, entityId }, orderBy: { createdAt: "asc" } });
  const users = await db.user.findMany({ where: { id: { in: [...new Set(comments.map((c) => c.userId))] } }, select: { id: true, name: true } });
  const name = (id: string) => users.find((u) => u.id === id)?.name ?? "Former member";
  return (
    <section className="card p-5">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {comments.length === 0 && <p className="muted mb-3">No comments yet. Board members and staff can annotate and discuss here.</p>}
      <ul className="space-y-3">
        {comments.map((c) => (
          <li key={c.id} className="rounded-lg bg-stone-50 p-3">
            <div className="text-xs text-stone-500"><span className="font-medium text-stone-700">{name(c.userId)}</span> · {date(c.createdAt)}</div>
            <p className="mt-1 whitespace-pre-wrap text-sm">{c.body}</p>
          </li>
        ))}
      </ul>
      {canComment && (
        <form action={addComment} className="mt-4 space-y-2">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="entityType" value={entityType} />
          <input type="hidden" name="entityId" value={entityId} />
          <input type="hidden" name="back" value={back} />
          <textarea name="body" className="input min-h-20" placeholder="Add a comment or question…" required />
          <Submit variant="secondary">Post comment</Submit>
        </form>
      )}
    </section>
  );
}
