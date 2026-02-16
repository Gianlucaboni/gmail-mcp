import { Router } from "express";
import { randomBytes, createHash } from "crypto";
import {
  getAuthCode,
  deleteAuthCode,
  getDcrClient,
  saveMcpToken,
  getMcpTokenByRefreshToken,
  deleteMcpToken,
} from "./store.js";

const TOKEN_EXPIRY_MS = 60 * 60 * 1000; // 1 hour

/**
 * POST /token
 *
 * Claude exchanges our auth code for an MCP access token.
 * Also handles refresh_token grant type.
 */
export function createTokenRouter(): Router {
  const router = Router();

  router.post("/token", async (req, res) => {
    const { grant_type } = req.body;

    if (grant_type === "authorization_code") {
      await handleAuthCodeGrant(req, res);
    } else if (grant_type === "refresh_token") {
      await handleRefreshTokenGrant(req, res);
    } else {
      res.status(400).json({
        error: "unsupported_grant_type",
        error_description:
          "Supported grant types: authorization_code, refresh_token",
      });
    }
  });

  return router;
}

async function handleAuthCodeGrant(
  req: { body: Record<string, string> },
  res: {
    status: (code: number) => { json: (body: unknown) => void };
    json: (body: unknown) => void;
  }
): Promise<void> {
  const {
    code,
    redirect_uri,
    client_id,
    client_secret,
    code_verifier,
  } = req.body;

  if (!code || !redirect_uri || !client_id || !client_secret || !code_verifier) {
    res.status(400).json({
      error: "invalid_request",
      error_description:
        "Missing required parameters: code, redirect_uri, client_id, client_secret, code_verifier",
    });
    return;
  }

  // Validate client credentials
  const client = await getDcrClient(client_id);
  if (!client || client.clientSecret !== client_secret) {
    res.status(401).json({
      error: "invalid_client",
      error_description: "Invalid client_id or client_secret",
    });
    return;
  }

  // Retrieve and validate the auth code
  const authCode = await getAuthCode(code);
  if (!authCode) {
    res.status(400).json({
      error: "invalid_grant",
      error_description: "Invalid or expired authorization code",
    });
    return;
  }

  // Validate redirect_uri matches
  if (authCode.redirectUri !== redirect_uri) {
    res.status(400).json({
      error: "invalid_grant",
      error_description: "redirect_uri mismatch",
    });
    return;
  }

  // Validate client_id matches
  if (authCode.clientId !== client_id) {
    res.status(400).json({
      error: "invalid_grant",
      error_description: "client_id mismatch",
    });
    return;
  }

  // Validate PKCE: SHA256(code_verifier) must match code_challenge
  if (authCode.codeChallengeMethod === "S256") {
    const expectedChallenge = createHash("sha256")
      .update(code_verifier)
      .digest("base64url");

    if (expectedChallenge !== authCode.codeChallenge) {
      res.status(400).json({
        error: "invalid_grant",
        error_description: "PKCE code_verifier does not match code_challenge",
      });
      return;
    }
  }

  // Delete the auth code (single use)
  await deleteAuthCode(code);

  // Generate MCP tokens
  const accessToken = randomBytes(32).toString("hex");
  const refreshToken = randomBytes(32).toString("hex");
  const expiresAt = Date.now() + TOKEN_EXPIRY_MS;

  await saveMcpToken({
    accessToken,
    refreshToken,
    userId: authCode.userId,
    clientId: client_id,
    scope: authCode.scope,
    expiresAt,
  });

  res.json({
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: Math.floor(TOKEN_EXPIRY_MS / 1000),
    refresh_token: refreshToken,
    scope: authCode.scope,
  });
}

async function handleRefreshTokenGrant(
  req: { body: Record<string, string> },
  res: {
    status: (code: number) => { json: (body: unknown) => void };
    json: (body: unknown) => void;
  }
): Promise<void> {
  const { refresh_token, client_id, client_secret } = req.body;

  if (!refresh_token || !client_id || !client_secret) {
    res.status(400).json({
      error: "invalid_request",
      error_description:
        "Missing required parameters: refresh_token, client_id, client_secret",
    });
    return;
  }

  // Validate client credentials
  const client = await getDcrClient(client_id);
  if (!client || client.clientSecret !== client_secret) {
    res.status(401).json({
      error: "invalid_client",
      error_description: "Invalid client_id or client_secret",
    });
    return;
  }

  // Find the token by refresh token
  const existingToken = await getMcpTokenByRefreshToken(refresh_token);
  if (!existingToken) {
    res.status(400).json({
      error: "invalid_grant",
      error_description: "Invalid refresh token",
    });
    return;
  }

  // Delete old token
  await deleteMcpToken(existingToken.accessToken);

  // Generate new tokens
  const newAccessToken = randomBytes(32).toString("hex");
  const newRefreshToken = randomBytes(32).toString("hex");
  const expiresAt = Date.now() + TOKEN_EXPIRY_MS;

  await saveMcpToken({
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
    userId: existingToken.userId,
    clientId: client_id,
    scope: existingToken.scope,
    expiresAt,
  });

  res.json({
    access_token: newAccessToken,
    token_type: "Bearer",
    expires_in: Math.floor(TOKEN_EXPIRY_MS / 1000),
    refresh_token: newRefreshToken,
    scope: existingToken.scope,
  });
}
