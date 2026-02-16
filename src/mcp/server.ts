import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { z } from "zod";
import type { Config } from "../config.js";
import { searchEmails } from "../gmail/search.js";
import { readEmail } from "../gmail/read.js";
import { sendEmail } from "../gmail/send.js";

export function createMcpServer(config: Config): McpServer {
  const server = new McpServer({
    name: "gmail-mcp",
    version: "1.0.0",
  });

  // --- ping (development/testing) ---
  server.registerTool("ping", {
    description: "Check if the Gmail MCP server is running",
  }, async () => {
    return {
      content: [{ type: "text", text: "pong" }],
    };
  });

  // --- send_email ---
  server.registerTool("send_email", {
    description:
      "Send an email via Gmail. The body should be HTML for rich formatting (paragraphs, bullet lists, bold, etc). Always include proper HTML structure with <p> tags for paragraphs and <ul>/<li> for bullet lists.",
    inputSchema: {
      to: z.array(z.string()).describe("Recipient email addresses"),
      subject: z.string().describe("Email subject line"),
      body: z
        .string()
        .describe(
          "Email body in HTML format. Use <p> for paragraphs, <ul><li> for bullet lists, <strong> for bold, <em> for italic."
        ),
      cc: z
        .array(z.string())
        .optional()
        .describe("CC recipient email addresses"),
      bcc: z
        .array(z.string())
        .optional()
        .describe("BCC recipient email addresses"),
    },
  }, async (args, extra) => {
    const userId = getUserId(config, extra);
    const result = await sendEmail(config, userId, args);
    return {
      content: [
        {
          type: "text",
          text: `Email sent successfully.\nMessage ID: ${result.messageId}\nThread ID: ${result.threadId}`,
        },
      ],
    };
  });

  // --- search_emails ---
  server.registerTool("search_emails", {
    description:
      "Search emails in Gmail using Gmail search syntax. Examples: 'from:alice@example.com', 'subject:meeting', 'is:unread', 'after:2025-01-01', 'has:attachment'. Combine queries: 'from:bob is:unread after:2025-06-01'.",
    inputSchema: {
      query: z
        .string()
        .describe("Gmail search query (same syntax as Gmail search bar)"),
      maxResults: z
        .number()
        .min(1)
        .max(50)
        .optional()
        .describe("Maximum number of results to return (default: 10, max: 50)"),
    },
  }, async (args, extra) => {
    const userId = getUserId(config, extra);
    const results = await searchEmails(config, userId, args);
    if (results.length === 0) {
      return {
        content: [{ type: "text", text: "No emails found matching the query." }],
      };
    }
    const formatted = results
      .map(
        (email, i) =>
          `${i + 1}. **${email.subject}**\n   From: ${email.from}\n   Date: ${email.date}\n   ID: ${email.id}\n   ${email.isUnread ? "[UNREAD]" : "[READ]"}\n   ${email.snippet}`
      )
      .join("\n\n");
    return {
      content: [{ type: "text", text: formatted }],
    };
  });

  // --- read_email ---
  server.registerTool("read_email", {
    description:
      "Read the full content of a specific email by its message ID. Use search_emails first to find message IDs.",
    inputSchema: {
      messageId: z.string().describe("The Gmail message ID to read"),
    },
  }, async (args, extra) => {
    const userId = getUserId(config, extra);
    const email = await readEmail(config, userId, args);
    let text = `**Subject:** ${email.subject}\n**From:** ${email.from}\n**To:** ${email.to}\n**Date:** ${email.date}\n**Thread ID:** ${email.threadId}\n\n---\n\n${email.body}`;
    if (email.attachments.length > 0) {
      text += `\n\n---\n**Attachments:**\n`;
      email.attachments.forEach((att) => {
        text += `- ${att.filename} (${att.mimeType}, ${Math.round(att.size / 1024)}KB)\n`;
      });
    }
    return {
      content: [{ type: "text", text }],
    };
  });

  return server;
}

/**
 * Extract the user ID from the auth info or fall back to dev config.
 * In production, our auth middleware stores the userId in authInfo.extra.
 */
function getUserId(config: Config, extra: { authInfo?: AuthInfo }): string {
  // In production: authInfo.extra contains the user ID (set by our auth middleware)
  if (extra.authInfo?.extra?.userId && typeof extra.authInfo.extra.userId === "string") {
    return extra.authInfo.extra.userId;
  }
  // In development with AUTH_DISABLED: use the dev email
  if (config.authDisabled && config.devGoogleUserEmail) {
    return config.devGoogleUserEmail;
  }
  throw new Error("Authentication required. No user ID found in request.");
}
