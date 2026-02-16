import type { Config } from "../config.js";
import { getGmailClient } from "./client.js";

export interface EmailContent {
  id: string;
  threadId: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  body: string;
  attachments: Array<{
    filename: string;
    mimeType: string;
    size: number;
  }>;
}

export async function readEmail(
  config: Config,
  userId: string,
  params: { messageId: string }
): Promise<EmailContent> {
  const gmail = await getGmailClient(config, userId);

  const response = await gmail.users.messages.get({
    userId: "me",
    id: params.messageId,
    format: "full",
  });

  const message = response.data;
  const headers = message.payload?.headers ?? [];
  const getHeader = (name: string) =>
    headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ??
    "";

  // Extract body and attachments
  const bodyResult = { textPlain: "", textHtml: "" };
  const attachments: EmailContent["attachments"] = [];

  extractParts(message.payload, bodyResult, attachments);

  // Prefer plain text for LLM readability, fall back to stripped HTML, then snippet
  let body = bodyResult.textPlain;
  if (!body && bodyResult.textHtml) {
    body = stripHtml(bodyResult.textHtml);
  }
  if (!body) {
    body = message.snippet ?? "";
  }

  return {
    id: message.id ?? "",
    threadId: message.threadId ?? "",
    from: getHeader("From"),
    to: getHeader("To"),
    subject: getHeader("Subject"),
    date: getHeader("Date"),
    body,
    attachments,
  };
}

/**
 * Recursively extract body text and attachment metadata from message parts.
 */
function extractParts(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  part: any,
  bodyResult: { textPlain: string; textHtml: string },
  attachments: EmailContent["attachments"]
): void {
  if (!part) return;

  const mimeType = part.mimeType ?? "";

  // If this part has body data, extract it
  if (part.body?.data) {
    const decoded = decodeBase64Url(part.body.data);
    if (mimeType === "text/plain" && !bodyResult.textPlain) {
      bodyResult.textPlain = decoded;
    } else if (mimeType === "text/html" && !bodyResult.textHtml) {
      bodyResult.textHtml = decoded;
    }
  }

  // Track attachments
  if (part.filename && part.filename.length > 0 && part.body) {
    attachments.push({
      filename: part.filename,
      mimeType,
      size: part.body.size ?? 0,
    });
  }

  // Recurse into multipart sub-parts
  if (part.parts && Array.isArray(part.parts)) {
    for (const subPart of part.parts) {
      extractParts(subPart, bodyResult, attachments);
    }
  }
}

/**
 * Decode base64url-encoded string.
 */
function decodeBase64Url(data: string): string {
  const base64 = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(base64, "base64").toString("utf-8");
}

/**
 * Strip HTML tags for plain text output.
 */
function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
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
