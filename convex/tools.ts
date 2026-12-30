import { v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { isAdmin, requireIdentity } from "./auth";

const categories = ["power tools", "garden", "kitchen", "camping", "other"];

function cleanText(value: string, field: string, max = 500) {
  const cleaned = value.trim();
  if (!cleaned) throw new Error(`${field} is required`);
  if (cleaned.length > max) throw new Error(`${field} is too long`);
  return cleaned;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

async function approvedConflict(ctx: any, toolId: string, startDate: string, endDate: string, excludeRequestId?: string) {
  const requests = await ctx.db
    .query("borrowRequests")
    .withIndex("by_tool", (q: any) => q.eq("toolId", toolId))
    .take(100);
  return requests.some(
    (request: any) =>
      request._id !== excludeRequestId &&
      request.status === "approved" &&
      request.startDate <= endDate &&
      startDate <= request.endDate,
  );
}

export const listPublicTools = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .order("desc")
      .take(50);
    return tools.map((tool) => ({
      _id: tool._id,
      name: tool.name,
      category: tool.category,
    }));
  },
});

export const listCatalog = query({
  args: { category: v.optional(v.string()), today: v.string() },
  handler: async (ctx, args) => {
    await requireIdentity(ctx);
    let tools = await ctx.db
      .query("tools")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .order("desc")
      .take(100);
    if (args.category && args.category !== "all") {
      tools = tools.filter((tool) => tool.category === args.category);
    }

    const today = args.today;
    return await Promise.all(
      tools.map(async (tool) => {
        const requests = await ctx.db
          .query("borrowRequests")
          .withIndex("by_tool", (q) => q.eq("toolId", tool._id))
          .collect();
        const booked = requests.some(
          (request) => request.status === "approved" && request.endDate >= today,
        );
        return {
          _id: tool._id,
          ownerClerkId: tool.ownerClerkId,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          availability: booked ? "booked" : "available",
        };
      }),
    );
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const identity = await requireIdentity(ctx);
    return await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerClerkId", identity.subject))
      .order("desc")
      .take(100);
  },
});

export const createTool = mutation({
  args: {
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    const category = cleanText(args.category, "category", 80).toLowerCase();
    if (!categories.includes(category)) throw new Error("Choose a supported category");
    const now = Date.now();
    return await ctx.db.insert("tools", {
      ownerClerkId: identity.subject,
      name: cleanText(args.name, "name", 120),
      category,
      condition: cleanText(args.condition, "condition", 120),
      description: cleanText(args.description, "description", 1000),
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const updateTool = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    const tool = await ctx.db.get("tools", args.toolId);
    if (!tool || tool.status === "removed") throw new Error("Tool not found");
    if (tool.ownerClerkId !== identity.subject) throw new Error("Only the owner can edit this listing");
    const category = cleanText(args.category, "category", 80).toLowerCase();
    if (!categories.includes(category)) throw new Error("Choose a supported category");
    await ctx.db.patch("tools", args.toolId, {
      name: cleanText(args.name, "name", 120),
      category,
      condition: cleanText(args.condition, "condition", 120),
      description: cleanText(args.description, "description", 1000),
      updatedAt: Date.now(),
    });
  },
});

export const removeTool = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    const tool = await ctx.db.get("tools", args.toolId);
    if (!tool) throw new Error("Tool not found");
    const admin = await isAdmin(ctx, identity.subject, identity.email);
    if (tool.ownerClerkId !== identity.subject && !admin) {
      throw new Error("Only the owner or an admin can remove this listing");
    }
    await ctx.db.patch("tools", args.toolId, { status: "removed", updatedAt: Date.now() });
  },
});

export const createBorrowRequest = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(args.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(args.endDate)) {
      throw new Error("Use ISO calendar dates");
    }
    if (args.endDate < args.startDate) throw new Error("End date must be after the start date");
    if (args.startDate < todayIso()) throw new Error("Choose a future loan period");

    const tool = await ctx.db.get("tools", args.toolId);
    if (!tool || tool.status !== "active") throw new Error("Tool is not available");
    if (tool.ownerClerkId === identity.subject) throw new Error("You cannot borrow your own tool");
    if (await approvedConflict(ctx, args.toolId, args.startDate, args.endDate)) {
      throw new Error("This tool is already booked for those dates");
    }

    const now = Date.now();
    const requestId = await ctx.db.insert("borrowRequests", {
      toolId: args.toolId,
      borrowerClerkId: identity.subject,
      lenderClerkId: tool.ownerClerkId,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      reminderCount: 0,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.n8n.sendRequestNotification, {
      requestId,
      idempotencyKey: `request-created:${requestId}`,
    });
    return requestId;
  },
});

export const respondToRequest = mutation({
  args: {
    requestId: v.id("borrowRequests"),
    decision: v.union(v.literal("approved"), v.literal("declined")),
  },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    const request = await ctx.db.get("borrowRequests", args.requestId);
    if (!request) throw new Error("Request not found");
    if (request.lenderClerkId !== identity.subject) throw new Error("Only the lender can answer this request");
    if (request.status !== "pending") throw new Error("This request has already been answered");
    if (
      args.decision === "approved" &&
      (await approvedConflict(ctx, request.toolId, request.startDate, request.endDate, request._id))
    ) {
      throw new Error("This tool already has an approved overlapping loan");
    }
    await ctx.db.patch("borrowRequests", args.requestId, { status: args.decision, updatedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.n8n.sendRequestNotification, {
      requestId: args.requestId,
      idempotencyKey: `request-${args.decision}:${args.requestId}`,
    });
  },
});

export const markReturned = mutation({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    const request = await ctx.db.get("borrowRequests", args.requestId);
    if (!request) throw new Error("Request not found");
    if (![request.lenderClerkId, request.borrowerClerkId].includes(identity.subject)) {
      throw new Error("Only a participant can mark this loan returned");
    }
    if (request.status !== "approved") throw new Error("Only an approved loan can be returned");
    await ctx.db.patch("borrowRequests", args.requestId, { status: "returned", updatedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.n8n.sendRequestNotification, {
      requestId: args.requestId,
      idempotencyKey: `request-returned:${args.requestId}`,
    });
  },
});
