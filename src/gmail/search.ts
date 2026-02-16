import type { Config } from "../config.js";
import { getGmailClient } from "./client.js";

export interface SearchResult {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
  isUnread: boolean;
}

export async function searchEmails(
  config: Config,
  userId: string,
  params: { query: string; maxResults?: number }
): Promise<SearchResult[]> {
  const gmail = await getGmailClient(config, userId);
  const maxResults = params.maxResults ?? 10;

  // List message IDs matching the query
  const listResponse = await gmail.users.messages.list({
    userId: "me",
    q: params.query,
    maxResults,
  });

  const messages = listResponse.data.messages ?? [];
  if (messages.length === 0) return [];

  // Fetch metadata for each message
  const results: SearchResult[] = [];
  for (const msg of messages) {
    if (!msg.id) continue;

    const detail = await gmail.users.messages.get({
      userId: "me",
      id: msg.id,
      format: "metadata",
      metadataHeaders: ["From", "Subject", "Date"],
    });

    const headers = detail.data.payload?.headers ?? [];
    const getHeader = (name: string) =>
      headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())
        ?.value ?? "";

    results.push({
      id: msg.id,
      threadId: detail.data.threadId ?? "",
      from: getHeader("From"),
      subject: getHeader("Subject"),
      date: getHeader("Date"),
      snippet: detail.data.snippet ?? "",
      isUnread: detail.data.labelIds?.includes("UNREAD") ?? false,
    });
  }

  return results;
}
