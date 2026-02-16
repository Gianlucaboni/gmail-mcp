import express from "express";
import { randomUUID } from "crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { loadConfig } from "./config.js";
import { createMcpServer } from "./mcp/server.js";
import { createMetadataRouter } from "./auth/metadata.js";
import { createRegisterRouter } from "./auth/register.js";
import { createAuthorizeRouter } from "./auth/authorize.js";
import { createCallbackRouter } from "./auth/callback.js";
import { createTokenRouter } from "./auth/token.js";
import { createAuthMiddleware } from "./auth/middleware.js";

const config = loadConfig();
const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check
app.get("/", (_req, res) => {
  res.json({ status: "ok", service: "gmail-mcp" });
});

// --- OAuth Discovery & Registration ---
app.use(createMetadataRouter(config));
app.use(createRegisterRouter());
app.use(createAuthorizeRouter(config));
app.use(createCallbackRouter(config));
app.use(createTokenRouter());

// --- Auth Middleware for MCP endpoint ---
const authMiddleware = createAuthMiddleware(config);

// --- MCP Streamable HTTP Transport ---

// Map of session ID -> { transport, server }
const sessions = new Map<
  string,
  { transport: StreamableHTTPServerTransport; server: McpServer }
>();

// Handle POST /mcp - initialization and JSON-RPC messages
app.post("/mcp", authMiddleware, async (req, res) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;

  if (sessionId && sessions.has(sessionId)) {
    // Existing session: forward to its transport
    const session = sessions.get(sessionId)!;
    await session.transport.handleRequest(req, res, req.body);
    return;
  }

  // New session: create transport + server
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: () => randomUUID(),
  });

  const server = createMcpServer(config);

  await server.connect(transport);

  // Store session after connection (sessionId is set during handleRequest)
  transport.onclose = () => {
    const sid = transport.sessionId;
    if (sid) {
      sessions.delete(sid);
      console.error(`Session ${sid} closed`);
    }
  };

  await transport.handleRequest(req, res, req.body);

  // Now the transport has a session ID
  if (transport.sessionId) {
    sessions.set(transport.sessionId, { transport, server });
    console.error(`Session ${transport.sessionId} created`);
  }
});

// Handle GET /mcp - SSE stream for server-initiated messages
app.get("/mcp", authMiddleware, async (req, res) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;
  if (!sessionId || !sessions.has(sessionId)) {
    res.status(400).json({ error: "Invalid or missing session ID" });
    return;
  }
  const session = sessions.get(sessionId)!;
  await session.transport.handleRequest(req, res);
});

// Handle DELETE /mcp - session cleanup
app.delete("/mcp", authMiddleware, async (req, res) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;
  if (!sessionId || !sessions.has(sessionId)) {
    res.status(400).json({ error: "Invalid or missing session ID" });
    return;
  }
  const session = sessions.get(sessionId)!;
  await session.transport.handleRequest(req, res);
  sessions.delete(sessionId);
});

// Start server
app.listen(config.port, () => {
  console.error(`Gmail MCP server running on port ${config.port}`);
  console.error(`MCP endpoint: ${config.serverUrl}/mcp`);
  if (config.authDisabled) {
    console.error(`WARNING: Auth is DISABLED (AUTH_DISABLED=true)`);
  }
});
