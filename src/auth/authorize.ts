import { Router } from "express";
import { v4 as uuidv4 } from "uuid";
import { google } from "googleapis";
import type { Config } from "../config.js";
import { getDcrClient, saveOAuthSession } from "./store.js";

/**
 * GET /authorize
 *
 * Claude redirects the user here. We validate the request,
 * store the OAuth state, and redirect to Google's OAuth consent screen.
 */
export function createAuthorizeRouter(config: Config): Router {
  const router = Router();

  router.get("/authorize", async (req, res) => {
    const {
      client_id,
      redirect_uri,
      response_type,
      state,
      code_challenge,
      code_challenge_method,
      scope,
      resource,
    } = req.query as Record<string, string>;

    // Validate required params
    if (!client_id || !redirect_uri || !state || !code_challenge) {
      res.status(400).json({
        error: "invalid_request",
        error_description:
          "Missing required parameters: client_id, redirect_uri, state, code_challenge",
      });
      return;
    }

    if (response_type !== "code") {
      res.status(400).json({
        error: "unsupported_response_type",
        error_description: "Only response_type=code is supported",
      });
      return;
    }

    // Validate client_id exists (DCR)
    const client = await getDcrClient(client_id);
    if (!client) {
      res.status(400).json({
        error: "invalid_client",
        error_description: "Unknown client_id. Register via POST /register first.",
      });
      return;
    }

    // Validate redirect_uri matches registered URIs
    if (!client.redirectUris.includes(redirect_uri)) {
      res.status(400).json({
        error: "invalid_request",
        error_description: "redirect_uri does not match any registered URI",
      });
      return;
    }

    // Generate session ID to correlate Google callback
    const sessionId = uuidv4();

    // Store OAuth state in Firestore
    await saveOAuthSession(sessionId, {
      clientId: client_id,
      redirectUri: redirect_uri,
      state,
      codeChallenge: code_challenge,
      codeChallengeMethod: code_challenge_method ?? "S256",
      scope: scope ?? "gmail.send gmail.readonly",
      resource: resource ?? undefined,
      createdAt: Date.now(),
    });

    // Build Google OAuth consent URL
    const oauth2Client = new google.auth.OAuth2(
      config.googleClientId,
      config.googleClientSecret,
      `${config.serverUrl}/callback`
    );

    const googleAuthUrl = oauth2Client.generateAuthUrl({
      access_type: "offline",
      prompt: "consent",
      scope: config.gmailScopes,
      state: sessionId, // our session ID, so we can correlate the callback
    });

    // Redirect user to Google consent screen
    res.redirect(googleAuthUrl);
  });

  return router;
}
