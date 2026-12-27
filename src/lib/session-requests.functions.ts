import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const notifySchema = z.object({
  providerId: z.string().uuid(),
  requesterName: z.string().min(1).max(120),
  listingHeadline: z.string().max(200),
  message: z.string().max(2000),
});

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Sends an email notification (including Gmail addresses) to the mentor/service
 * provider when someone submits a session request.
 *
 * Security: looks up the recipient's email strictly server-side using
 * SUPABASE_SERVICE_ROLE_KEY so user emails are never exposed to the browser.
 * Requires RESEND_API_KEY in server env to actually dispatch the email.
 */
export const notifySessionRequestEmail = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => notifySchema.parse(d))
  .handler(async ({ data }): Promise<{ emailed: boolean; reason?: string }> => {
    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const resendApiKey = process.env.RESEND_API_KEY;

    if (!resendApiKey) {
      return { emailed: false, reason: "email_provider_not_configured" };
    }
    if (!supabaseUrl || !serviceRoleKey) {
      return { emailed: false, reason: "service_role_not_configured" };
    }

    try {
      const admin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const { data: userRes, error: userErr } = await admin.auth.admin.getUserById(data.providerId);
      if (userErr || !userRes?.user?.email) {
        return { emailed: false, reason: "recipient_email_unavailable" };
      }

      const toEmail = userRes.user.email;
      const fromEmail = process.env.NOTIFICATION_FROM_EMAIL || "HerSpace <onboarding@resend.dev>";
      const appUrl = process.env.SITE_URL || process.env.VITE_SITE_URL || "https://herspace.app";
      const safeName = escapeHtml(data.requesterName);
      const safeHeadline = escapeHtml(data.listingHeadline || "your service");
      const safeMessage = escapeHtml(data.message).replace(/\n/g, "<br/>");

      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [toEmail],
          subject: `New HerSpace request from ${data.requesterName}`,
          text: [
            `Hi there,`,
            ``,
            `${data.requesterName} requested a session for "${data.listingHeadline || "your service"}" on HerSpace.`,
            ``,
            `Message:`,
            data.message,
            ``,
            `View & respond in HerSpace: ${appUrl}/mentorship`,
          ].join("\n"),
          html: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #2b211f;">
              <p style="text-transform: uppercase; letter-spacing: 0.14em; font-size: 11px; color: #b4536b; margin: 0 0 8px;">HerSpace · Mentorship &amp; Services</p>
              <h2 style="font-family: Georgia, serif; font-style: italic; margin: 0 0 12px;">You have a new session request</h2>
              <p style="font-size: 14px; line-height: 1.6;">
                <strong>${safeName}</strong> requested a session for <strong>${safeHeadline}</strong>.
              </p>
              <div style="background: #faf5f3; border: 1px solid #eadad5; border-radius: 12px; padding: 14px 16px; margin: 16px 0; font-size: 14px; line-height: 1.6;">
                ${safeMessage}
              </div>
              <a href="${escapeHtml(appUrl)}/mentorship" style="display: inline-block; background: #b4536b; color: #ffffff; text-decoration: none; padding: 10px 20px; border-radius: 999px; font-size: 13px; font-weight: 600;">
                View &amp; Respond in HerSpace
              </a>
            </div>
          `,
        }),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        console.warn("Resend email send failed:", res.status, body);
        return { emailed: false, reason: `resend_${res.status}` };
      }

      return { emailed: true };
    } catch (err) {
      console.warn("Session request email notification error:", err);
      return { emailed: false, reason: "unexpected_error" };
    }
  });
