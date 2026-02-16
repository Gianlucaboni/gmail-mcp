# Gmail MCP

A remote [Model Context Protocol](https://modelcontextprotocol.io/) (MCP) server that enables Claude.ai to send and read emails via Gmail.

## Features

- **Send Emails** — Send HTML-formatted emails with CC/BCC support
- **Search Emails** — Full Gmail search syntax (`from:`, `subject:`, `is:unread`, `after:`, `has:attachment`, etc.)
- **Read Emails** — Fetch full email content, headers, and attachment metadata
- **OAuth 2.0** — Secure Google OAuth with PKCE, dynamic client registration, and automatic token refresh
- **Firestore Storage** — Persistent token and session storage via Google Cloud Firestore

## Tech Stack

TypeScript · Node.js 18+ · Express 5 · MCP SDK · Gmail API · Firestore · Nodemailer · Docker

## Getting Started

### Prerequisites

- Node.js 18+
- A Google Cloud project with:
  - Gmail API enabled
  - OAuth 2.0 credentials configured
  - Firestore database (or emulator for local dev)

### Installation

```bash
npm install
```

### Configuration

Copy the example environment file and fill in your values:

```bash
cp .env.example .env
```

| Variable | Description |
|---|---|
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |
| `SERVER_URL` | Server URL (`http://localhost:8080` for local dev) |
| `GOOGLE_CLOUD_PROJECT` | GCP project ID for Firestore |
| `PORT` | Server port (default: `8080`) |

For local development, you can also set:

| Variable | Description |
|---|---|
| `AUTH_DISABLED` | Set to `true` to bypass auth middleware |
| `GOOGLE_REFRESH_TOKEN` | Hardcoded refresh token (skips OAuth flow) |
| `GOOGLE_USER_EMAIL` | Email for hardcoded token mode |

### Running

**Development:**

```bash
npm run dev
```

**Production:**

```bash
npm run build
npm start
```

**Docker:**

```bash
docker build -t gmail-mcp .
docker run -p 8080:8080 --env-file .env gmail-mcp
```

## Project Structure

```
src/
├── index.ts              # Express app & MCP HTTP transport
├── config.ts             # Configuration loading
├── auth/                 # OAuth 2.0 flow (DCR, authorize, callback, token)
│   ├── middleware.ts      # Bearer token validation
│   ├── store.ts           # Firestore database operations
│   ├── metadata.ts        # .well-known/oauth metadata
│   ├── register.ts        # Dynamic Client Registration
│   ├── authorize.ts       # Authorization endpoint
│   ├── callback.ts        # OAuth callback handler
│   └── token.ts           # Token issuance & refresh
├── gmail/                # Gmail API integration
│   ├── client.ts          # Authenticated Gmail client factory
│   ├── send.ts            # Email sending with MIME formatting
│   ├── read.ts            # Email reading & body extraction
│   └── search.ts          # Email search
├── mcp/                  # MCP server
│   └── server.ts          # Tool registration (send_email, search_emails, read_email, ping)
└── services/
    └── firestore.ts       # Firestore singleton
```

## MCP Tools

| Tool | Description |
|---|---|
| `send_email` | Send an email with HTML body, CC/BCC support |
| `search_emails` | Search emails using Gmail query syntax (max 50 results) |
| `read_email` | Read full email content by message ID |
| `ping` | Health check / connectivity test |

## OAuth Flow

1. Client registers via Dynamic Client Registration
2. Client initiates authorization → user consents on Google
3. Server exchanges auth code for Google tokens, stores in Firestore
4. MCP access/refresh tokens issued to client
5. Bearer token authenticates subsequent MCP requests
6. Token refresh handled transparently

## Gmail API Scopes

- `gmail.send` — Send emails
- `gmail.readonly` — Read and search emails

## Deployment

Designed for **Google Cloud Run**. The included `Dockerfile` uses a multi-stage build with Node.js 18-slim for minimal image size.

## License

MIT
