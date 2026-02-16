import { google, gmail_v1 } from "googleapis";
import type { Config } from "../config.js";
import { getGoogleTokens, updateGoogleAccessToken } from "../auth/store.js";

/**
 * Get an authenticated Gmail API client for the given user.
 *
 * In development (AUTH_DISABLED + GOOGLE_REFRESH_TOKEN in env),
 * uses the hardcoded refresh token.
 *
 * In production, reads Google tokens from Firestore and
 * auto-refreshes the access token when expired.
 */
export async function getGmailClient(
  config: Config,
  userId: string
): Promise<gmail_v1.Gmail> {
  const oauth2Client = new google.auth.OAuth2(
    config.googleClientId,
    config.googleClientSecret
  );

  if (config.authDisabled && config.devGoogleRefreshToken) {
    // Development mode: use hardcoded refresh token
    oauth2Client.setCredentials({
      refresh_token: config.devGoogleRefreshToken,
    });
  } else {
    // Production mode: load tokens from Firestore
    const tokens = await getGoogleTokens(userId);
    if (!tokens) {
      throw new Error(
        `No Google tokens found for user ${userId}. Please re-authorize.`
      );
    }

    oauth2Client.setCredentials({
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
      expiry_date: tokens.expiresAt,
    });

    // Listen for token refresh events to update Firestore
    oauth2Client.on("tokens", async (newTokens) => {
      if (newTokens.access_token) {
        await updateGoogleAccessToken(
          userId,
          newTokens.access_token,
          newTokens.expiry_date ?? Date.now() + 3600 * 1000
        );
      }
    });
  }

  return google.gmail({ version: "v1", auth: oauth2Client });
}
