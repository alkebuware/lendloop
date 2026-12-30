import type { MutationCtx, QueryCtx } from "./_generated/server";
import { env } from "./_generated/server";

type AuthCtx = QueryCtx | MutationCtx;

export async function requireIdentity(ctx: AuthCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity?.subject) {
    throw new Error("Authentication required");
  }
  return identity;
}

export function isConfiguredAdminEmail(email?: string | null) {
  if (!email) return false;
  const admins = (env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(email.toLowerCase());
}

export async function isAdmin(ctx: AuthCtx, clerkId: string, email?: string | null) {
  if (isConfiguredAdminEmail(email)) return true;
  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkId))
    .unique();
  return user?.role === "admin";
}

export async function requireAdmin(ctx: AuthCtx) {
  const identity = await requireIdentity(ctx);
  if (!(await isAdmin(ctx, identity.subject, identity.email))) {
    throw new Error("Admin role required");
  }
  return identity;
}
