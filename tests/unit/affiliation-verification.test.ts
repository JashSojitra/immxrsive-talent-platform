import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  getConfiguredVerificationMailer,
  parseSender,
  verificationEmailHtml,
  verificationEmailText,
} from "@/email/affiliation-verification";
import { getAffiliationVerificationConfig } from "@/verification/config";
import {
  createRateLimitKey,
  createVerificationToken,
  hashVerificationToken,
} from "@/verification/security";
import { normalizeInstitutionalEmail } from "@/verification/validation";

describe("affiliation verification primitives", () => {
  test("accepts only an exact configured domain and normalizes case", () => {
    const domains = new Set(["algomau.ca"]);
    expect(normalizeInstitutionalEmail(" Student@AlgomaU.ca ", domains))
      .toBe("student@algomau.ca");
    expect(normalizeInstitutionalEmail("student@sub.algomau.ca", domains)).toBeNull();
    expect(normalizeInstitutionalEmail("student@algomau.ca.example.com", domains)).toBeNull();
    expect(normalizeInstitutionalEmail("student@gmail.com", domains)).toBeNull();
    expect(normalizeInstitutionalEmail("algomau.ca", domains)).toBeNull();
  });

  test("caps link lifetime at 30 minutes and supports configured domains", () => {
    const config = getAffiliationVerificationConfig({
      BETTER_AUTH_SECRET: "a-secure-test-secret-with-at-least-32-characters",
      BETTER_AUTH_URL: "https://talent.example.test/path",
      ALGOMA_APPROVED_EMAIL_DOMAINS: "algomau.ca, students.algoma.test",
      AFFILIATION_VERIFICATION_TTL_MINUTES: "90",
    });
    expect(config.ttlMinutes).toBe(30);
    expect(config.applicationBaseUrl).toBe("https://talent.example.test");
    expect(config.approvedDomains).toEqual(new Set(["algomau.ca", "students.algoma.test"]));
  });

  test("requires an HTTPS public origin in production", () => {
    expect(() => getAffiliationVerificationConfig({
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: "a-secure-test-secret-with-at-least-32-characters",
      BETTER_AUTH_URL: "http://talent.example.test",
    })).toThrow("must use HTTPS");
  });

  test("allows the explicit controlled browser runtime to use loopback HTTP", () => {
    const config = getAffiliationVerificationConfig({
      NODE_ENV: "production",
      IMMXRSIVE_BROWSER_TEST_RUNTIME: "1",
      BETTER_AUTH_SECRET: "a-secure-test-secret-with-at-least-32-characters",
      BETTER_AUTH_URL: "http://127.0.0.1:3100",
    });
    expect(config.applicationBaseUrl).toBe("http://127.0.0.1:3100");
  });

  test("generates high-entropy opaque tokens and stable non-reversible hashes", () => {
    const first = createVerificationToken();
    const second = createVerificationToken();
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(second).not.toBe(first);
    expect(hashVerificationToken(first)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashVerificationToken(first)).not.toContain(first);
    expect(createRateLimitKey("secret", "action", "student")).not.toContain("student");
  });

  test("builds branded text and HTML without injecting the link as markup", () => {
    const message = {
      to: "student@algomau.ca",
      verifyUrl: "https://example.test/student/verify?token=abc&next=\"bad\"",
      expiresMinutes: 30,
      idempotencyKey: "challenge-id",
    };
    const text = verificationEmailText(message);
    expect(text).toContain("expires in 30 minutes");
    const html = verificationEmailHtml(message);
    expect(html).toContain("NOT IMMXRSIVE");
    expect(html).toContain("NCoE ImmXrsive Talent &amp; Industry Platform");
    expect(text).toContain("National Centre of Excellence for Immersive Technology, Algoma University");
    expect(html).toContain("&amp;next=&quot;bad&quot;");
    expect(html).not.toContain('next="bad"');
  });

  test("GMAIL_SMTP_HOST and GMAIL_SMTP_PORT point the Gmail sender at another SMTP server", () => {
    const createGmailTransport = vi.fn(() => ({ sendMail: vi.fn() }));
    const createResendClient = vi.fn();
    getConfiguredVerificationMailer({
      EMAIL_PROVIDER: "gmail", GMAIL_SMTP_USER: "sender@lab.example", GMAIL_SMTP_APP_PASSWORD: "test-app-password",
      GMAIL_SMTP_HOST: "smtp.lab.example", GMAIL_SMTP_PORT: "587",
    }, { createGmailTransport, createResendClient: createResendClient as never });
    expect(createGmailTransport).toHaveBeenCalledWith(expect.objectContaining({
      host: "smtp.lab.example", port: 587, secure: false, tls: { minVersion: "TLSv1.2", servername: "smtp.lab.example" },
    }));
    getConfiguredVerificationMailer({
      EMAIL_PROVIDER: "gmail", GMAIL_SMTP_USER: "sender@lab.example", GMAIL_SMTP_APP_PASSWORD: "test-app-password", GMAIL_SMTP_PORT: "not-a-port",
    }, { createGmailTransport, createResendClient: createResendClient as never });
    expect(createGmailTransport).toHaveBeenLastCalledWith(expect.objectContaining({ host: "smtp.gmail.com", port: 465, secure: true }));
  });

  test("selects Gmail without falling through and sends from the configured account", async () => {
    const sendMail = vi.fn(async () => ({ accepted: ["student@algomau.ca"], rejected: [] }));
    const createGmailTransport = vi.fn(() => ({ sendMail }));
    const createResendClient = vi.fn(() => ({
      emails: { send: vi.fn(async () => ({ error: null })) },
    }));
    const mailer = getConfiguredVerificationMailer({
      EMAIL_PROVIDER: "gmail",
      GMAIL_SMTP_USER: "sender@gmail.com",
      GMAIL_SMTP_APP_PASSWORD: "test-app-password",
      RESEND_API_KEY: "unused-resend-key",
    }, { createGmailTransport, createResendClient });

    expect(mailer).not.toBeNull();
    expect(createGmailTransport).toHaveBeenCalledWith(expect.objectContaining({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: "sender@gmail.com", pass: "test-app-password" },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    }));
    expect(createResendClient).not.toHaveBeenCalled();

    await mailer?.sendVerificationEmail({
      to: "student@algomau.ca",
      verifyUrl: "https://talent.example.test/student/verify?token=test-token",
      expiresMinutes: 30,
      idempotencyKey: "challenge-id",
    });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      from: { name: "NOT ImmXrsive", address: "sender@gmail.com" },
      to: "student@algomau.ca",
      envelope: { from: "sender@gmail.com", to: "student@algomau.ca" },
      subject: "Verify your Algoma University affiliation",
      text: expect.stringContaining("expires in 30 minutes"),
      html: expect.stringContaining("NOT IMMXRSIVE"),
      disableFileAccess: true,
      disableUrlAccess: true,
    }));
  });

  test("SMTP sends from AFFILIATION_EMAIL_FROM (From and envelope) with an optional Reply-To, separate from the login", async () => {
    const sendMail = vi.fn(async () => ({ accepted: ["student@algomau.ca"] }));
    const createGmailTransport = vi.fn(() => ({ sendMail }));
    const mailer = getConfiguredVerificationMailer({
      EMAIL_PROVIDER: "gmail",
      GMAIL_SMTP_HOST: "smtp-relay.brevo.com",
      GMAIL_SMTP_PORT: "587",
      GMAIL_SMTP_USER: "9a1b2c001@smtp-brevo.com",
      GMAIL_SMTP_APP_PASSWORD: "relay-key",
      AFFILIATION_EMAIL_FROM: "NCoE ImmXrsive <ncoe@dilab.ca>",
      AFFILIATION_EMAIL_REPLY_TO: "ncoe@dilab.ca",
    }, { createGmailTransport, createResendClient: vi.fn() as never });
    expect(createGmailTransport).toHaveBeenCalledWith(expect.objectContaining({ auth: { user: "9a1b2c001@smtp-brevo.com", pass: "relay-key" } }));
    await mailer?.sendVerificationEmail({ to: "student@algomau.ca", verifyUrl: "https://talent.example.test/v?token=t", expiresMinutes: 30, idempotencyKey: "challenge-id" });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      from: { name: "NCoE ImmXrsive", address: "ncoe@dilab.ca" },
      replyTo: "ncoe@dilab.ca",
      envelope: { from: "ncoe@dilab.ca", to: "student@algomau.ca" },
      messageId: "<challenge-id@dilab.ca>",
    }));
  });

  test("SMTP keeps From = login when AFFILIATION_EMAIL_FROM is unset, and refuses an unusable sender or Reply-To", async () => {
    const sendMail = vi.fn(async () => ({ accepted: ["student@algomau.ca"] }));
    const factories = { createGmailTransport: vi.fn(() => ({ sendMail })), createResendClient: vi.fn() as never };
    const base = { EMAIL_PROVIDER: "gmail", GMAIL_SMTP_USER: "sender@gmail.com", GMAIL_SMTP_APP_PASSWORD: "test-app-password" };
    const mailer = getConfiguredVerificationMailer(base, factories);
    await mailer?.sendVerificationEmail({ to: "student@algomau.ca", verifyUrl: "https://talent.example.test/v?token=t", expiresMinutes: 30, idempotencyKey: "challenge-id" });
    const sent = (sendMail.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(sent).toMatchObject({ from: { name: "NOT ImmXrsive", address: "sender@gmail.com" }, envelope: { from: "sender@gmail.com", to: "student@algomau.ca" }, messageId: "<challenge-id@not-immxrsive.local>" });
    expect(sent).not.toHaveProperty("replyTo");
    expect(getConfiguredVerificationMailer({ ...base, AFFILIATION_EMAIL_FROM: "not an address" }, factories)).toBeNull();
    expect(getConfiguredVerificationMailer({ ...base, AFFILIATION_EMAIL_REPLY_TO: "nobody" }, factories)).toBeNull();
    expect(getConfiguredVerificationMailer({ ...base, AFFILIATION_EMAIL_FROM: "verify@lab.example" }, factories)).not.toBeNull();
  });

  test("parseSender reads both sender formats", () => {
    expect(parseSender("NCoE ImmXrsive <ncoe@dilab.ca>")).toEqual({ name: "NCoE ImmXrsive", address: "ncoe@dilab.ca" });
    expect(parseSender("\"NCoE, Algoma\" <ncoe@dilab.ca>")).toEqual({ name: "NCoE, Algoma", address: "ncoe@dilab.ca" });
    expect(parseSender("ncoe@dilab.ca")).toEqual({ name: "NOT ImmXrsive", address: "ncoe@dilab.ca" });
    expect(parseSender("NCoE <not-an-address>")).toBeNull();
  });

  test("fails closed for missing or unknown provider configuration", () => {
    const factories = {
      createGmailTransport: vi.fn(() => ({ sendMail: vi.fn() })),
      createResendClient: vi.fn(() => ({
        emails: { send: vi.fn(async () => ({ error: null })) },
      })),
    };
    expect(getConfiguredVerificationMailer({
      EMAIL_PROVIDER: "gmail",
      GMAIL_SMTP_USER: "sender@gmail.com",
    }, factories)).toBeNull();
    expect(getConfiguredVerificationMailer({
      EMAIL_PROVIDER: "unsupported",
      GMAIL_SMTP_USER: "sender@gmail.com",
      GMAIL_SMTP_APP_PASSWORD: "secret",
      RESEND_API_KEY: "resend-key",
      AFFILIATION_EMAIL_FROM: "Sender <sender@example.test>",
    }, factories)).toBeNull();
    expect(factories.createGmailTransport).not.toHaveBeenCalled();
    expect(factories.createResendClient).not.toHaveBeenCalled();
  });

  test("uses Resend only when selected and preserves its configured sender", async () => {
    const resendSend = vi.fn(async () => ({ error: null }));
    const createGmailTransport = vi.fn(() => ({ sendMail: vi.fn() }));
    const createResendClient = vi.fn(() => ({ emails: { send: resendSend } }));
    const mailer = getConfiguredVerificationMailer({
      EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "resend-key",
      AFFILIATION_EMAIL_FROM: "NOT ImmXrsive <verify@example.test>",
      GMAIL_SMTP_USER: "unused@gmail.com",
      GMAIL_SMTP_APP_PASSWORD: "unused-password",
    }, { createGmailTransport, createResendClient });

    await mailer?.sendVerificationEmail({
      to: "student@algomau.ca",
      verifyUrl: "https://talent.example.test/student/verify?token=test-token",
      expiresMinutes: 30,
      idempotencyKey: "challenge-id",
    });
    expect(createResendClient).toHaveBeenCalledWith("resend-key");
    expect(createGmailTransport).not.toHaveBeenCalled();
    expect(resendSend).toHaveBeenCalledWith(expect.objectContaining({
      from: "NOT ImmXrsive <verify@example.test>",
      to: "student@algomau.ca",
    }), { idempotencyKey: "challenge-id" });
  });

  test("returns a sanitized error when Gmail rejects or times out", async () => {
    const secret = "private-app-password";
    const mailer = getConfiguredVerificationMailer({
      EMAIL_PROVIDER: "gmail",
      GMAIL_SMTP_USER: "sender@gmail.com",
      GMAIL_SMTP_APP_PASSWORD: secret,
    }, {
      createGmailTransport: () => ({
        sendMail: vi.fn(async () => {
          throw new Error(`Authentication failed for ${secret} at smtp.gmail.com`);
        }),
      }),
      createResendClient: vi.fn(() => ({
        emails: { send: vi.fn(async () => ({ error: null })) },
      })),
    });

    const delivery = mailer?.sendVerificationEmail({
      to: "student@algomau.ca",
      verifyUrl: "https://talent.example.test/student/verify?token=raw-token",
      expiresMinutes: 30,
      idempotencyKey: "challenge-id",
    });
    await expect(delivery).rejects.toThrow("Gmail SMTP did not accept");
    await expect(delivery).rejects.not.toThrow(secret);
    await expect(delivery).rejects.not.toThrow("raw-token");
  });
});
