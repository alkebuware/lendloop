import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { env, httpAction } from "./_generated/server";
import { verifyHmac } from "./n8n";

const http = httpRouter();

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function authorized(body: string, request: Request) {
  const secret = env.N8N_CONVEX_SHARED_SECRET;
  if (!secret) return false;
  return await verifyHmac(
    body,
    request.headers.get("x-lendloop-timestamp"),
    request.headers.get("x-lendloop-signature"),
    secret,
  );
}

http.route({
  path: "/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    if (!(await authorized("", request))) return jsonResponse(401, { error: "invalid signature" });
    const loans = await ctx.runQuery(internal.reminders.overdueLoans, { today: new Date().toISOString().slice(0, 10) });
    return jsonResponse(200, { loans });
  }),
});

http.route({
  path: "/reminder-status",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const body = await request.text();
    if (!(await authorized(body, request))) return jsonResponse(401, { error: "invalid signature" });

    let payload: { requestId?: string; reminderSentAt?: number; idempotencyKey?: string };
    try {
      payload = JSON.parse(body);
    } catch {
      return jsonResponse(400, { error: "invalid json" });
    }
    if (!payload.requestId || !payload.reminderSentAt || !payload.idempotencyKey) {
      return jsonResponse(400, { error: "requestId, reminderSentAt and idempotencyKey are required" });
    }

    const result = await ctx.runMutation(internal.reminders.recordReminder, {
      requestId: payload.requestId as any,
      reminderSentAt: payload.reminderSentAt,
      idempotencyKey: payload.idempotencyKey,
    });
    return jsonResponse(200, result);
  }),
});

export default http;
