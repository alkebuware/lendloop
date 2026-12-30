import { v } from "convex/values";
import { internal } from "./_generated/api";
import { env, internalAction } from "./_generated/server";

const encoder = new TextEncoder();

export async function signBody(body: string, secret: string, timestamp: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${body}`));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function verifyHmac(body: string, timestamp: string | null, signature: string | null, secret: string) {
  if (!timestamp || !signature) return false;
  const timestampNumber = Number(timestamp);
  const age = Math.abs(Math.floor(Date.now() / 1000) - timestampNumber);
  if (!Number.isFinite(timestampNumber) || age > 300) return false;
  const expected = await signBody(body, secret, timestamp);
  if (expected.length !== signature.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
  }
  return difference === 0;
}

export const sendRequestNotification = internalAction({
  args: { requestId: v.id("borrowRequests"), idempotencyKey: v.string() },
  handler: async (ctx, args) => {
    const webhookUrl = env.N8N_WEBHOOK_URL;
    const secret = env.N8N_WEBHOOK_SECRET;
    if (!webhookUrl || !secret) {
      console.warn("n8n notification skipped: webhook URL or shared secret is not configured");
      return;
    }

    const request = await ctx.runQuery(internal.reminders.getNotificationPayload, {
      requestId: args.requestId,
    });
    if (!request) return;

    const payload = {
      idempotencyKey: args.idempotencyKey,
      requestId: args.requestId,
      status: request.status,
      toolName: request.toolName,
      startDate: request.startDate,
      endDate: request.endDate,
      borrowerClerkId: request.borrowerClerkId,
      lenderClerkId: request.lenderClerkId,
    };
    const body = JSON.stringify(payload);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-lendloop-timestamp": timestamp,
        "x-lendloop-signature": await signBody(body, secret, timestamp),
      },
      body,
    });
    if (!response.ok) {
      throw new Error(`n8n webhook failed with HTTP ${response.status}`);
    }

    await ctx.runMutation(internal.reminders.recordAutomationEvent, {
      idempotencyKey: args.idempotencyKey,
      requestId: args.requestId,
      kind: "request-notification",
      detail: `Webhook accepted with HTTP ${response.status}`,
    });
  },
});
