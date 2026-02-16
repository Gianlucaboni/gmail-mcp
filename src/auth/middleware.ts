import type { Request, Response, NextFunction } from "express";
import type { Config } from "../config.js";
import { getMcpTokenByAccessToken } from "./store.js";

/**
 * Auth middleware for the /mcp endpoint.
 * Validates the Bearer token and attaches auth info to the request.
 *
 * When AUTH_DISABLED=true, skips validation (for development).
 */
export function createAuthMiddleware(config: Config) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (config.authDisabled) {
      // Development mode: skip auth
      next();
      return;
    }

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res
        .status(401)
        .set(
          "WWW-Authenticate",
          `Bearer resource_metadata="${config.serverUrl}/.well-known/oauth-protected-resource"`
        )
        .json({
          error: "unauthorized",
          error_description: "Missing or invalid Bearer token",
        });
      return;
    }

    const token = authHeader.slice(7); // Remove "Bearer "

    const mcpToken = await getMcpTokenByAccessToken(token);
    if (!mcpToken) {
      res
        .status(401)
        .set(
          "WWW-Authenticate",
          `Bearer resource_metadata="${config.serverUrl}/.well-known/oauth-protected-resource"`
        )
        .json({
          error: "invalid_token",
          error_description: "Token is invalid or expired",
        });
      return;
    }

    // Attach auth info to the request so the transport can pass it to tool handlers.
    // The MCP SDK's StreamableHTTPServerTransport reads `req.auth` and passes it as
    // `extra.authInfo` to tool callbacks.
    (req as Request & { auth: unknown }).auth = {
      token,
      clientId: mcpToken.clientId,
      scopes: mcpToken.scope.split(" "),
      expiresAt: Math.floor(mcpToken.expiresAt / 1000),
      extra: {
        userId: mcpToken.userId,
      },
    };

    next();
  };
}
