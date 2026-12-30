import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";

export const getNotificationPayload = internalQuery({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, args) => {
    const request = await ctx.db.get("borrowRequests", args.requestId);
    if (!request) return null;
    const tool = await ctx.db.get("tools", request.toolId);
    return {
      status: request.status,
      toolName: tool?.name ?? "Tool",
      startDate: request.startDate,
      endDate: request.endDate,
      borrowerClerkId: request.borrowerClerkId,
      lenderClerkId: request.lenderClerkId,
    };
  },
});

export const overdueLoans = internalQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    const today = args.today;
    const requests = await ctx.db
      .query("borrowRequests")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .take(500);
    const overdue = requests.filter((request) => request.endDate < today);
    return await Promise.all(
      overdue.map(async (request) => {
        const tool = await ctx.db.get("tools", request.toolId);
        return {
          requestId: request._id,
          toolName: tool?.name ?? "Tool",
          endDate: request.endDate,
          borrowerClerkId: request.borrowerClerkId,
          lenderClerkId: request.lenderClerkId,
          reminderCount: request.reminderCount,
        };
      }),
    );
  },
});

export const recordReminder = internalMutation({
  args: {
    requestId: v.id("borrowRequests"),
    reminderSentAt: v.number(),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotency_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .unique();
    if (existing) return { duplicate: true };

    const request = await ctx.db.get("borrowRequests", args.requestId);
    if (!request) throw new Error("Request not found");
    if (request.status !== "approved") return { duplicate: false, skipped: true };

    await ctx.db.patch("borrowRequests", args.requestId, {
      reminderCount: request.reminderCount + 1,
      lastReminderAt: args.reminderSentAt,
      updatedAt: Date.now(),
    });
    await ctx.db.insert("automationEvents", {
      idempotencyKey: args.idempotencyKey,
      requestId: args.requestId,
      kind: "overdue-reminder",
      detail: "Reminder recorded by n8n",
      createdAt: Date.now(),
    });
    return { duplicate: false, skipped: false };
  },
});

export const recordAutomationEvent = internalMutation({
  args: {
    idempotencyKey: v.string(),
    requestId: v.optional(v.id("borrowRequests")),
    kind: v.string(),
    detail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotency_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .unique();
    if (existing) return existing._id;
    return await ctx.db.insert("automationEvents", {
      idempotencyKey: args.idempotencyKey,
      requestId: args.requestId,
      kind: args.kind,
      detail: args.detail,
      createdAt: Date.now(),
    });
  },
});
