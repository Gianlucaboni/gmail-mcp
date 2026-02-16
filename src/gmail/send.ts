import nodemailer from "nodemailer";
import type { Config } from "../config.js";
import { getGmailClient } from "./client.js";

export interface SendResult {
  messageId: string;
  threadId: string;
}

export async function sendEmail(
  config: Config,
  userId: string,
  params: {
    to: string[];
    subject: string;
    body: string;
    cc?: string[];
    bcc?: string[];
  }
): Promise<SendResult> {
  const gmail = await getGmailClient(config, userId);

  // Use nodemailer to construct a proper MIME message
  // with multipart/alternative (text/plain + text/html)
  const transport = nodemailer.createTransport({
    streamTransport: true,
    newline: "unix",
    buffer: true,
  });

  const plainText = htmlToPlainText(params.body);

  const info = await transport.sendMail({
    to: params.to.join(", "),
    subject: params.subject,
    text: plainText,
    html: wrapHtmlBody(params.body),
    cc: params.cc?.join(", "),
    bcc: params.bcc?.join(", "),
  });

  // Encode the MIME message as base64url
  const mimeMessage = (info.message as Buffer)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  // Send via Gmail API
  const response = await gmail.users.messages.send({
    userId: "me",
    requestBody: {
      raw: mimeMessage,
    },
  });

  return {
    messageId: response.data.id ?? "",
    threadId: response.data.threadId ?? "",
  };
}

/**
 * Wrap the HTML body in a proper email HTML structure with inline styles
 * for consistent rendering across email clients.
 */
function wrapHtmlBody(html: string): string {
  // If the body already contains <html> or <body>, return as-is
  if (/<html[\s>]/i.test(html) || /<body[\s>]/i.test(html)) {
    return html;
  }

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.6; color: #333333; margin: 0; padding: 16px;">
${html}
</body>
</html>`;
}

/**
 * Convert HTML to plain text for the text/plain alternative part.
 */
function htmlToPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<\/h[1-6]>/gi, "\n\n")
    .replace(/<h[1-6][^>]*>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
