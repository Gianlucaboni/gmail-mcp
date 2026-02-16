import { Router } from "express";
import type { Config } from "../config.js";

/**
 * Creates routes for OAuth discovery endpoints (RFC 8414 / RFC 9728).
 * Claude uses these to discover how to authenticate with our server.
 */
export function createMetadataRouter(config: Config): Router {
  const router = Router();

  // RFC 9728: Protected Resource Metadata
  // Claude fetches this first when it gets a 401 from /mcp
  router.get(
    "/.well-known/oauth-protected-resource",
    (_req, res) => {
      res.json({
        resource: `${config.serverUrl}/mcp`,
        authorization_servers: [config.serverUrl],
        scopes_supported: ["gmail.send", "gmail.readonly"],
        bearer_methods_supported: ["header"],
      });
    }
  );

  // RFC 8414: Authorization Server Metadata
  // Claude fetches this to know our OAuth endpoints
  router.get(
    "/.well-known/oauth-authorization-server",
    (_req, res) => {
      res.json({
        issuer: config.serverUrl,
        authorization_endpoint: `${config.serverUrl}/authorize`,
        token_endpoint: `${config.serverUrl}/token`,
        registration_endpoint: `${config.serverUrl}/register`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
        scopes_supported: ["gmail.send", "gmail.readonly"],
        token_endpoint_auth_methods_supported: ["client_secret_post"],
      });
    }
  );

  return router;
}
