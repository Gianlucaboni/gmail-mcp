import { Router } from "express";
import { randomBytes } from "crypto";
import { google } from "googleapis";
import type { Config } from "../config.js";
import {
  getOAuthSession,
  deleteOAuthSession,
  saveGoogleTokens,
  saveAuthCode,
} from "./store.js";

/**
 * GET /callback
 *
 * Google redirects the user here after they approve Gmail access.
 * We exchange Google's code for tokens, store them,
 * generate our own auth code, and redirect to Claude's callback.
 */
export function createCallbackRouter(config: Config): Router {
  const router = Router();

  router.get("/callback", async (req, res) => {
    const { code: googleCode, state: sessionId, error } = req.query as Record<string, string>;

    if (error) {
      res.status(400).json({
        error: "access_denied",
        error_description: `Google OAuth error: ${error}`,
      });
      return;
    }

    if (!googleCode || !sessionId) {
      res.status(400).json({
        error: "invalid_request",
        error_description: "Missing code or state from Google callback",
      });
      return;
    }

    // Retrieve our stored OAuth session
    const session = await getOAuthSession(sessionId);
    if (!session) {
      res.status(400).json({
        error: "invalid_request",
        error_description: "OAuth session expired or not found",
      });
      return;
    }

    // Exchange Google auth code for tokens
    const oauth2Client = new google.auth.OAuth2(
      config.googleClientId,
      config.googleClientSecret,
      `${config.serverUrl}/callback`
    );

    let googleTokens;
    try {
      const { tokens } = await oauth2Client.getToken(googleCode);
      googleTokens = tokens;
    } catch (err) {
      res.status(500).json({
        error: "server_error",
        error_description: `Failed to exchange Google auth code: ${err instanceof Error ? err.message : String(err)}`,
      });
      return;
    }

    if (!googleTokens.refresh_token) {
      res.status(500).json({
        error: "server_error",
        error_description:
          "Google did not return a refresh token. Try revoking app access in Google Account settings and re-authorizing.",
      });
      return;
    }

    // Get user's email to use as userId
    oauth2Client.setCredentials(googleTokens);
    const gmail = google.gmail({ version: "v1", auth: oauth2Client });
    let userEmail: string;
    try {
      const profile = await gmail.users.getProfile({ userId: "me" });
      userEmail = profile.data.emailAddress ?? "";
      if (!userEmail) throw new Error("No email in profile");
    } catch (err) {
      res.status(500).json({
        error: "server_error",
        error_description: `Failed to get Gmail profile: ${err instanceof Error ? err.message : String(err)}`,
      });
      return;
    }

    // Store Google tokens in Firestore (keyed by email)
    await saveGoogleTokens(userEmail, {
      accessToken: googleTokens.access_token ?? "",
      refreshToken: googleTokens.refresh_token,
      expiresAt: googleTokens.expiry_date ?? Date.now() + 3600 * 1000,
      email: userEmail,
    });

    // Generate our own MCP authorization code
    const mcpAuthCode = randomBytes(32).toString("hex");

    await saveAuthCode({
      code: mcpAuthCode,
      userId: userEmail,
      clientId: session.clientId,
      codeChallenge: session.codeChallenge,
      codeChallengeMethod: session.codeChallengeMethod,
      redirectUri: session.redirectUri,
      scope: session.scope,
      resource: session.resource,
      expiresAt: Date.now() + 10 * 60 * 1000, // 10 minutes
    });

    // Clean up the session
    await deleteOAuthSession(sessionId);

    // Redirect to Claude's callback with our auth code
    const redirectUrl = new URL(session.redirectUri);
    redirectUrl.searchParams.set("code", mcpAuthCode);
    redirectUrl.searchParams.set("state", session.state);

    res.redirect(redirectUrl.toString());
  });

  return router;
}
