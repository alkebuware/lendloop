import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { isConfiguredAdminEmail, requireAdmin, requireIdentity } from "./auth";

export const ensureUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await requireIdentity(ctx);
    const now = Date.now();
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .unique();

    if (existing) {
      const role = isConfiguredAdminEmail(identity.email) ? "admin" : existing.role;
      await ctx.db.patch("users", existing._id, {
        email: identity.email ?? existing.email,
        name: identity.name ?? existing.name,
        role,
        updatedAt: now,
      });
      return existing._id;
    }

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      email: identity.email,
      name: identity.name,
      role: isConfiguredAdminEmail(identity.email) ? "admin" : "user",
      trustedLender: false,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity?.subject) return null;
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .unique();
    return user
      ? {
          _id: user._id,
          role: user.role,
          trustedLender: user.trustedLender,
        }
      : { role: isConfiguredAdminEmail(identity.email) ? "admin" : "user", trustedLender: false };
  },
});

export const setRole = mutation({
  args: { clerkId: v.string(), role: v.union(v.literal("admin"), v.literal("user")) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", args.clerkId))
      .unique();
    if (!user) throw new Error("User not found");
    await ctx.db.patch("users", user._id, { role: args.role, updatedAt: Date.now() });
  },
});

export const setTrustedLender = mutation({
  args: { clerkId: v.string(), trusted: v.boolean() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", args.clerkId))
      .unique();
    if (!user) throw new Error("User not found");
    await ctx.db.patch("users", user._id, { trustedLender: args.trusted, updatedAt: Date.now() });
  },
});
