export interface Config {
  googleClientId: string;
  googleClientSecret: string;
  serverUrl: string;
  gcpProject: string;
  port: number;
  authDisabled: boolean;
  // Dev-only: hardcoded Google tokens for testing without OAuth
  devGoogleRefreshToken?: string;
  devGoogleUserEmail?: string;
  gmailScopes: string[];
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function loadConfig(): Config {
  const authDisabled = process.env.AUTH_DISABLED === "true";

  return {
    googleClientId: authDisabled
      ? process.env.GOOGLE_CLIENT_ID ?? ""
      : requireEnv("GOOGLE_CLIENT_ID"),
    googleClientSecret: authDisabled
      ? process.env.GOOGLE_CLIENT_SECRET ?? ""
      : requireEnv("GOOGLE_CLIENT_SECRET"),
    serverUrl: process.env.SERVER_URL ?? "http://localhost:8080",
    gcpProject: process.env.GOOGLE_CLOUD_PROJECT ?? "",
    port: parseInt(process.env.PORT ?? "8080", 10),
    authDisabled,
    devGoogleRefreshToken: process.env.GOOGLE_REFRESH_TOKEN,
    devGoogleUserEmail: process.env.GOOGLE_USER_EMAIL,
    gmailScopes: [
      "https://www.googleapis.com/auth/gmail.send",
      "https://www.googleapis.com/auth/gmail.readonly",
    ],
  };
}
