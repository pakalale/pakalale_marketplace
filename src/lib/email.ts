import nodemailer, { type Transporter } from "nodemailer";
import type { NextRequest } from "next/server";

let transporter: Transporter | null | undefined;

function getTransporter() {
  if (transporter !== undefined) return transporter;
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    transporter = null;
    return transporter;
  }
  const port = Number(SMTP_PORT) || 587;
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  return transporter;
}

export function emailVerificationEnabled() {
  return getTransporter() !== null || process.env.NODE_ENV !== "production";
}

export function appUrl(request: NextRequest) {
  const configured = process.env.APP_URL || process.env.NEXTAUTH_URL;
  if (!configured) return request.nextUrl.origin;
  try {
    // Callers append paths themselves, so only the origin is a valid base.
    return new URL(configured).origin;
  } catch {
    return configured.replace(/\/$/, "");
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

type Mail = { to: string; subject: string; text: string; html: string };

/** True when an email can actually reach someone: SMTP is set, or dev prints the link. */
export function emailSendingAvailable() {
  return getTransporter() !== null || process.env.NODE_ENV !== "production";
}

async function deliver(mail: Mail, logLabel: string, url: string) {
  const transport = getTransporter();
  if (!transport) {
    console.info(`[email not configured] ${logLabel} for ${mail.to}: ${url}`);
    return;
  }
  const from = process.env.EMAIL_FROM || process.env.SMTP_USER;
  try {
    await transport.sendMail({ ...mail, from });
  } catch (error) {
    // Fall back to the authenticated SMTP sender if a custom From address is rejected.
    if (from !== process.env.SMTP_USER && process.env.SMTP_USER) {
      console.warn(`${logLabel} email failed with configured From; retrying with SMTP user:`, error);
      await transport.sendMail({ ...mail, from: process.env.SMTP_USER });
    } else {
      throw error;
    }
  }
}

export async function sendVerificationEmail(to: string, firstName: string, url: string) {
  const safeName = escapeHtml(firstName);
  await deliver(
    {
      to,
      subject: "Confirm your email for PakalaleMarket.com",
      text: `Welcome, ${firstName}! Confirm your email to finish creating your account: ${url}\n\nThis link expires in 24 hours.`,
      html: `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#0b1736"><h1>Welcome, ${safeName}!</h1><p>Confirm your email to finish creating your Pakalale account.</p><p><a href="${url}">Confirm my email</a></p><p>This link expires in 24 hours. If you did not create an account, ignore this email.</p></body></html>`,
    },
    "Confirm account",
    url,
  );
}

export async function sendPasswordResetEmail(to: string, firstName: string, url: string) {
  const safeName = escapeHtml(firstName);
  await deliver(
    {
      to,
      subject: "Set a new password for PakalaleMarket.com",
      text: `Hi ${firstName}, use this link to set a new password for your Pakalale account: ${url}\n\nThe link works for 1 hour and only once. If you did not ask for it, ignore this email: your password stays the same.`,
      html: `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#0b1736"><h1>Hi ${safeName},</h1><p>Use this link to set a new password for your Pakalale account.</p><p><a href="${url}">Set a new password</a></p><p>The link works for 1 hour and only once. If you did not ask for it, ignore this email: your password stays the same.</p></body></html>`,
    },
    "Reset password",
    url,
  );
}
