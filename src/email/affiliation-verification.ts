import "server-only";

import { createTransport, type SendMailOptions } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { Resend } from "resend";

export type VerificationEmail = {
  to: string;
  verifyUrl: string;
  expiresMinutes: number;
  idempotencyKey: string;
};

export interface VerificationMailer {
  sendVerificationEmail(message: VerificationEmail): Promise<void>;
}

type MailerFactories = {
  createGmailTransport: (options: SMTPTransport.Options) => GmailTransport;
  createResendClient: (apiKey: string) => ResendDeliveryClient;
};

type GmailTransport = {
  sendMail: (message: SendMailOptions) => Promise<{
    accepted?: Array<string | { address?: string }>;
  }>;
};

type ResendDeliveryClient = {
  emails: {
    send: (
      message: { from: string; to: string; subject: string; text: string; html: string },
      options: { idempotencyKey: string },
    ) => Promise<{ error: unknown | null }>;
  };
};

const DEFAULT_FACTORIES: MailerFactories = {
  createGmailTransport: (options) => createTransport(options),
  createResendClient: (apiKey) => new Resend(apiKey) as ResendDeliveryClient,
};

const GMAIL_SMTP_HOST = "smtp.gmail.com";
const GMAIL_SMTP_PORT = 465;
const GMAIL_CONNECTION_TIMEOUT_MS = 10_000;
const GMAIL_GREETING_TIMEOUT_MS = 10_000;
const GMAIL_SOCKET_TIMEOUT_MS = 20_000;

export function getConfiguredVerificationMailer(
  environment: Record<string, string | undefined> = process.env,
  factories: MailerFactories = DEFAULT_FACTORIES,
): VerificationMailer | null {
  const provider = environment.EMAIL_PROVIDER?.trim().toLowerCase() || "resend";
  if (provider === "gmail") return createGmailMailer(environment, factories);
  if (provider !== "resend") return null;

  const apiKey = environment.RESEND_API_KEY?.trim();
  const from = environment.AFFILIATION_EMAIL_FROM?.trim();
  if (!isConfiguredSecret(apiKey) || !from) return null;

  const replyTo = optionalReplyTo(environment);
  if (replyTo === false) return null;
  const resend = factories.createResendClient(apiKey);
  return {
    async sendVerificationEmail(message) {
      const { error } = await resend.emails.send(
        {
          from,
          to: message.to,
          ...(replyTo ? { replyTo } : {}),
          subject: "Verify your Algoma University affiliation",
          text: verificationEmailText(message),
          html: verificationEmailHtml(message),
        },
        { idempotencyKey: message.idempotencyKey },
      );
      if (error) throw new Error("The verification email provider rejected the request.");
    },
  };
}

function createGmailMailer(
  environment: Record<string, string | undefined>,
  factories: MailerFactories,
): VerificationMailer | null {
  const user = environment.GMAIL_SMTP_USER?.trim();
  const password = environment.GMAIL_SMTP_APP_PASSWORD?.trim();
  if (!isEmailAddress(user) || !isConfiguredSecret(password)) return null;

  // The From address and envelope sender: AFFILIATION_EMAIL_FROM when set (a relay such as Brevo needs a real
  // sender address that differs from its SMTP login), otherwise the SMTP login itself, as Gmail expects.
  const configuredFrom = environment.AFFILIATION_EMAIL_FROM?.trim();
  const sender = configuredFrom ? parseSender(configuredFrom) : { name: "NOT ImmXrsive", address: user };
  if (!sender) return null;
  const replyTo = optionalReplyTo(environment);
  if (replyTo === false) return null;

  // Gmail by default. GMAIL_SMTP_HOST / GMAIL_SMTP_PORT can point the same sign-in at another SMTP server
  // (a lab or university relay, or a local test catcher); port 465 uses TLS from the start, others upgrade if offered.
  const host = environment.GMAIL_SMTP_HOST?.trim() || GMAIL_SMTP_HOST;
  const requestedPort = Number(environment.GMAIL_SMTP_PORT?.trim() || GMAIL_SMTP_PORT);
  const port = Number.isInteger(requestedPort) && requestedPort > 0 && requestedPort < 65536 ? requestedPort : GMAIL_SMTP_PORT;
  const transport = factories.createGmailTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass: password },
    connectionTimeout: GMAIL_CONNECTION_TIMEOUT_MS,
    greetingTimeout: GMAIL_GREETING_TIMEOUT_MS,
    socketTimeout: GMAIL_SOCKET_TIMEOUT_MS,
    tls: { minVersion: "TLSv1.2", servername: host },
  });

  return {
    async sendVerificationEmail(message) {
      const mail: SendMailOptions = {
        from: sender,
        to: message.to,
        ...(replyTo ? { replyTo } : {}),
        envelope: { from: sender.address, to: message.to },
        subject: "Verify your Algoma University affiliation",
        text: verificationEmailText(message),
        html: verificationEmailHtml(message),
        messageId: `<${safeMessageId(message.idempotencyKey)}@${configuredFrom ? sender.address.split("@")[1] : "not-immxrsive.local"}>`,
        disableFileAccess: true,
        disableUrlAccess: true,
      };
      try {
        const result = await transport.sendMail(mail);
        if (!acceptedRecipient(result.accepted, message.to)) {
          throw new Error("Recipient was not accepted.");
        }
      } catch {
        throw new Error("Gmail SMTP did not accept the verification email.");
      }
    },
  };
}

export function verificationEmailText(message: VerificationEmail) {
  return [
    "Verify your Algoma University affiliation",
    "NOT ImmXrsive",
    "",
    "Use the secure link below to confirm that this university email belongs to you:",
    message.verifyUrl,
    "",
    `This link expires in ${message.expiresMinutes} minutes and can be used once.`,
    "If you did not request this email, you can ignore it.",
    "",
    "NCoE ImmXrsive Talent & Industry Platform · National Centre of Excellence for Immersive Technology, Algoma University.",
  ].join("\n");
}

export function verificationEmailHtml(message: VerificationEmail) {
  const verifyUrl = escapeHtml(message.verifyUrl);
  return `<!doctype html>
<html lang="en"><body style="margin:0;background:#071014;color:#f4f1e9;font-family:Arial,sans-serif">
<div style="max-width:600px;margin:0 auto;padding:40px 24px">
<p style="color:#76f7e6;font-size:12px;font-weight:700;letter-spacing:2px">NOT IMMXRSIVE</p>
<h1 style="font-size:30px;line-height:1.15">Verify your Algoma University affiliation</h1>
<p style="color:#b8c1be;line-height:1.6">Confirm your university email to unlock the verified student workspace.</p>
<p style="margin:32px 0"><a href="${verifyUrl}" style="display:inline-block;background:#76f7e6;color:#071014;padding:14px 22px;text-decoration:none;font-weight:700">Verify affiliation</a></p>
<p style="color:#b8c1be;line-height:1.6">This single-use link expires in ${message.expiresMinutes} minutes. If you did not request it, no action is needed.</p>
<p style="margin-top:32px;padding-top:18px;border-top:1px solid #263238;color:#89938f;font-size:12px;line-height:1.5">NCoE ImmXrsive Talent &amp; Industry Platform · National Centre of Excellence for Immersive Technology, Algoma University.</p>
</div></body></html>`;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

/** "Name <address@example.org>" or "address@example.org" → { name, address }; null when it is not a usable address. */
export function parseSender(value: string): { name: string; address: string } | null {
  const match = /^\s*(?:"?([^"<>]*?)"?\s*<([^<>\s]+)>|([^<>\s]+))\s*$/.exec(value);
  if (!match) return null;
  const address = (match[2] ?? match[3]).trim();
  if (!isEmailAddress(address)) return null;
  return { name: match[1]?.trim() || "NOT ImmXrsive", address };
}

/** AFFILIATION_EMAIL_REPLY_TO: the address replies go to. undefined when unset; false when set but not an address. */
function optionalReplyTo(environment: Record<string, string | undefined>): string | undefined | false {
  const value = environment.AFFILIATION_EMAIL_REPLY_TO?.trim();
  if (!value) return undefined;
  return isEmailAddress(value) ? value : false;
}

function isConfiguredSecret(value: string | undefined): value is string {
  return Boolean(value && !value.startsWith("REPLACE_WITH_"));
}

function isEmailAddress(value: string | undefined): value is string {
  return Boolean(value && /^[^\s@]+@[^\s@]+$/.test(value));
}

function safeMessageId(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 120) || "verification";
}

function acceptedRecipient(
  accepted: Array<string | { address?: string }> | undefined,
  recipient: string,
) {
  return accepted?.some((entry) => (
    typeof entry === "string" ? entry : entry.address
  )?.toLowerCase() === recipient.toLowerCase()) ?? false;
}
