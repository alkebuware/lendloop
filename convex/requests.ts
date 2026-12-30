import { v } from "convex/values";
import { query } from "./_generated/server";
import { isAdmin, requireIdentity } from "./auth";

async function withTool(ctx: any, request: any) {
  const tool = await ctx.db.get("tools", request.toolId);
  return {
    ...request,
    tool: tool
      ? {
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
        }
      : null,
  };
}

export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const identity = await requireIdentity(ctx);
    const requests = await ctx.db
      .query("borrowRequests")
      .withIndex("by_borrower", (q) => q.eq("borrowerClerkId", identity.subject))
      .order("desc")
      .take(100);
    return await Promise.all(requests.map((request) => withTool(ctx, request)));
  },
});

export const incomingRequests = query({
  args: {},
  handler: async (ctx) => {
    const identity = await requireIdentity(ctx);
    const requests = await ctx.db
      .query("borrowRequests")
      .withIndex("by_lender", (q) => q.eq("lenderClerkId", identity.subject))
      .order("desc")
      .take(100);
    return await Promise.all(requests.map((request) => withTool(ctx, request)));
  },
});

export const allLoans = query({
  args: {},
  handler: async (ctx) => {
    const identity = await requireIdentity(ctx);
    if (!(await isAdmin(ctx, identity.subject, identity.email))) throw new Error("Admin role required");
    const requests = await ctx.db.query("borrowRequests").order("desc").take(200);
    return await Promise.all(requests.map((request) => withTool(ctx, request)));
  },
});

export const automationForRequest = query({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    const request = await ctx.db.get("borrowRequests", args.requestId);
    if (!request) throw new Error("Request not found");
    const participant = [request.borrowerClerkId, request.lenderClerkId].includes(identity.subject);
    const admin = await isAdmin(ctx, identity.subject, identity.email);
    if (!participant && !admin) throw new Error("Not authorized for this loan");
    return await ctx.db
      .query("automationEvents")
      .withIndex("by_request", (q) => q.eq("requestId", args.requestId))
      .order("desc")
      .take(10);
  },
});
