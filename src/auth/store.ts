import { getFirestore } from "../services/firestore.js";

// --- Types ---

/** Temporary state during OAuth flow */
export interface OAuthSession {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  scope: string;
  resource?: string;
  createdAt: number; // epoch ms
}

/** Dynamically registered client (DCR) */
export interface DcrClient {
  clientId: string;
  clientSecret: string;
  clientName: string;
  redirectUris: string[];
  grantTypes: string[];
  responseTypes: string[];
  createdAt: number;
}

/** Short-lived authorization code */
export interface AuthCode {
  code: string;
  userId: string;
  clientId: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  redirectUri: string;
  scope: string;
  resource?: string;
  expiresAt: number; // epoch ms
}

/** MCP access/refresh token */
export interface McpToken {
  accessToken: string;
  refreshToken: string;
  userId: string;
  clientId: string;
  scope: string;
  expiresAt: number; // epoch ms
}

/** Google OAuth tokens per user */
export interface GoogleTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch ms
  email: string;
}

// --- Collections ---

const COLLECTIONS = {
  oauthSessions: "oauth_sessions",
  dcrClients: "dcr_clients",
  authCodes: "auth_codes",
  mcpTokens: "mcp_tokens",
  googleTokens: "google_tokens",
} as const;

// --- OAuth Sessions ---

export async function saveOAuthSession(
  sessionId: string,
  data: OAuthSession
): Promise<void> {
  const db = getFirestore();
  await db.collection(COLLECTIONS.oauthSessions).doc(sessionId).set(data);
}

export async function getOAuthSession(
  sessionId: string
): Promise<OAuthSession | null> {
  const db = getFirestore();
  const doc = await db
    .collection(COLLECTIONS.oauthSessions)
    .doc(sessionId)
    .get();
  if (!doc.exists) return null;
  const data = doc.data() as OAuthSession;
  // Check expiry (10 minutes)
  if (Date.now() - data.createdAt > 10 * 60 * 1000) {
    await db.collection(COLLECTIONS.oauthSessions).doc(sessionId).delete();
    return null;
  }
  return data;
}

export async function deleteOAuthSession(sessionId: string): Promise<void> {
  const db = getFirestore();
  await db.collection(COLLECTIONS.oauthSessions).doc(sessionId).delete();
}

// --- DCR Clients ---

export async function saveDcrClient(data: DcrClient): Promise<void> {
  const db = getFirestore();
  await db.collection(COLLECTIONS.dcrClients).doc(data.clientId).set(data);
}

export async function getDcrClient(
  clientId: string
): Promise<DcrClient | null> {
  const db = getFirestore();
  const doc = await db.collection(COLLECTIONS.dcrClients).doc(clientId).get();
  if (!doc.exists) return null;
  return doc.data() as DcrClient;
}

// --- Auth Codes ---

export async function saveAuthCode(data: AuthCode): Promise<void> {
  const db = getFirestore();
  await db.collection(COLLECTIONS.authCodes).doc(data.code).set(data);
}

export async function getAuthCode(code: string): Promise<AuthCode | null> {
  const db = getFirestore();
  const doc = await db.collection(COLLECTIONS.authCodes).doc(code).get();
  if (!doc.exists) return null;
  const data = doc.data() as AuthCode;
  if (Date.now() > data.expiresAt) {
    await db.collection(COLLECTIONS.authCodes).doc(code).delete();
    return null;
  }
  return data;
}

export async function deleteAuthCode(code: string): Promise<void> {
  const db = getFirestore();
  await db.collection(COLLECTIONS.authCodes).doc(code).delete();
}

// --- MCP Tokens ---

export async function saveMcpToken(data: McpToken): Promise<void> {
  const db = getFirestore();
  // Index by access token for fast lookup
  await db
    .collection(COLLECTIONS.mcpTokens)
    .doc(data.accessToken)
    .set(data);
}

export async function getMcpTokenByAccessToken(
  token: string
): Promise<McpToken | null> {
  const db = getFirestore();
  const doc = await db.collection(COLLECTIONS.mcpTokens).doc(token).get();
  if (!doc.exists) return null;
  const data = doc.data() as McpToken;
  if (Date.now() > data.expiresAt) return null;
  return data;
}

export async function getMcpTokenByRefreshToken(
  refreshToken: string
): Promise<McpToken | null> {
  const db = getFirestore();
  const snapshot = await db
    .collection(COLLECTIONS.mcpTokens)
    .where("refreshToken", "==", refreshToken)
    .limit(1)
    .get();
  if (snapshot.empty) return null;
  return snapshot.docs[0].data() as McpToken;
}

export async function deleteMcpToken(accessToken: string): Promise<void> {
  const db = getFirestore();
  await db.collection(COLLECTIONS.mcpTokens).doc(accessToken).delete();
}

// --- Google Tokens ---

export async function saveGoogleTokens(
  userId: string,
  data: GoogleTokens
): Promise<void> {
  const db = getFirestore();
  await db.collection(COLLECTIONS.googleTokens).doc(userId).set(data);
}

export async function getGoogleTokens(
  userId: string
): Promise<GoogleTokens | null> {
  const db = getFirestore();
  const doc = await db.collection(COLLECTIONS.googleTokens).doc(userId).get();
  if (!doc.exists) return null;
  return doc.data() as GoogleTokens;
}

export async function updateGoogleAccessToken(
  userId: string,
  accessToken: string,
  expiresAt: number
): Promise<void> {
  const db = getFirestore();
  await db.collection(COLLECTIONS.googleTokens).doc(userId).update({
    accessToken,
    expiresAt,
  });
}
