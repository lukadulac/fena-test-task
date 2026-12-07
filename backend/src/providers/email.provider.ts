import nodemailer from "nodemailer";
import { config } from "../config";

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  attachments: EmailAttachment[];
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<void>;
}

export class TemporaryEmailError extends Error {}

export function isPermanentEmailFailure(error: unknown): boolean {
  const code = (error as { responseCode?: unknown } | null)?.responseCode;
  return typeof code === "number" && code >= 500 && code < 600;
}

export class SmtpEmailProvider implements EmailProvider {
  private readonly transporter = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: false,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  constructor(private readonly failureRate: number) {}

  async send(message: EmailMessage): Promise<void> {
    if (Math.random() < this.failureRate) {
      throw new TemporaryEmailError("Simulated email outage (EMAIL_FAILURE_RATE)");
    }
    await this.transporter.sendMail({ from: `Fena Demo Shop <${config.EMAIL_FROM}>`, ...message });
  }
}

export const emailProvider: EmailProvider = new SmtpEmailProvider(config.EMAIL_FAILURE_RATE);
