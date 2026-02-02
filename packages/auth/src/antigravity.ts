/**
 * Google Antigravity OAuth implementation
 * Based on OpenClaw's google-antigravity-auth extension
 */

import { createHash, randomBytes } from "node:crypto";
import { type Server, createServer } from "node:http";

export interface AntigravityAuthOptions {
  /** Open URL in browser */
  openUrl: (url: string) => Promise<void>;
  /** Prompt user for input (for manual flow) */
  prompt: (message: string) => Promise<string>;
  /** Log message */
  log: (message: string) => void;
  /** Is running in remote/SSH environment */
  isRemote?: boolean;
}

export interface AntigravityTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  email?: string;
  projectId: string;
}

// OAuth constants from OpenClaw
const decode = (s: string) => Buffer.from(s, "base64").toString();
const CLIENT_ID = decode(
  "MTA3MTAwNjA2MDU5MS10bWhzc2luMmgyMWxjcmUyMzV2dG9sb2poNGc0MDNlcC5hcHBzLmdvb2dsZXVzZXJjb250ZW50LmNvbQ=="
);
const CLIENT_SECRET = decode("R09DU1BYLUs1OEZXUjQ4NkxkTEoxbUxCOHNYQzR6NnFEQWY=");
const REDIRECT_URI = "http://localhost:51121/oauth-callback";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const DEFAULT_PROJECT_ID = "rising-fact-p41fc";

const SCOPES = [
  "https://www.googleapis.com/auth/cloud-platform",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile",
  "https://www.googleapis.com/auth/cclog",
  "https://www.googleapis.com/auth/experimentsandconfigs",
];

const CODE_ASSIST_ENDPOINTS = [
  "https://cloudcode-pa.googleapis.com",
  "https://daily-cloudcode-pa.sandbox.googleapis.com",
];

function generatePkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("hex");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

function buildAuthUrl(params: { challenge: string; state: string }): string {
  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", CLIENT_ID);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", REDIRECT_URI);
  url.searchParams.set("scope", SCOPES.join(" "));
  url.searchParams.set("code_challenge", params.challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", params.state);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  return url.toString();
}

async function startCallbackServer(params: { timeoutMs: number }): Promise<{
  waitForCallback: () => Promise<URL>;
  close: () => Promise<void>;
}> {
  const port = 51121;
  let settled = false;
  let resolveCallback: (url: URL) => void;
  let rejectCallback: (err: Error) => void;

  const callbackPromise = new Promise<URL>((resolve, reject) => {
    resolveCallback = (url) => {
      if (settled) return;
      settled = true;
      resolve(url);
    };
    rejectCallback = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };
  });

  const timeout = setTimeout(() => {
    rejectCallback(new Error("Timed out waiting for OAuth callback"));
  }, params.timeoutMs);

  const server: Server = createServer((request, response) => {
    if (!request.url) {
      response.writeHead(400);
      response.end("Missing URL");
      return;
    }

    const url = new URL(request.url, `http://localhost:${port}`);
    if (url.pathname !== "/oauth-callback") {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(`
      <!DOCTYPE html>
      <html>
        <head><title>ArtemisTower OAuth</title></head>
        <body>
          <h1>Authentication complete</h1>
          <p>You can return to the terminal.</p>
        </body>
      </html>
    `);

    resolveCallback(url);
    setImmediate(() => server.close());
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });

  return {
    waitForCallback: () => callbackPromise,
    close: () =>
      new Promise<void>((resolve) => {
        clearTimeout(timeout);
        server.close(() => resolve());
      }),
  };
}

async function exchangeCode(params: {
  code: string;
  verifier: string;
}): Promise<{ access: string; refresh: string; expires: number }> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      code: params.code,
      grant_type: "authorization_code",
      redirect_uri: REDIRECT_URI,
      code_verifier: params.verifier,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Token exchange failed: ${text}`);
  }

  const data = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };

  const access = data.access_token?.trim();
  const refresh = data.refresh_token?.trim();
  const expiresIn = data.expires_in ?? 0;

  if (!access) throw new Error("Token exchange returned no access_token");
  if (!refresh) throw new Error("Token exchange returned no refresh_token");

  // Subtract 5 minutes for safety margin
  const expires = Date.now() + expiresIn * 1000 - 5 * 60 * 1000;
  return { access, refresh, expires };
}

async function fetchUserEmail(accessToken: string): Promise<string | undefined> {
  try {
    const response = await fetch("https://www.googleapis.com/oauth2/v1/userinfo?alt=json", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) return undefined;
    const data = (await response.json()) as { email?: string };
    return data.email;
  } catch {
    return undefined;
  }
}

async function fetchProjectId(accessToken: string): Promise<string> {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
    "User-Agent": "google-api-nodejs-client/9.15.1",
    "X-Goog-Api-Client": "google-cloud-sdk vscode_cloudshelleditor/0.1",
    "Client-Metadata": JSON.stringify({
      ideType: "IDE_UNSPECIFIED",
      platform: "PLATFORM_UNSPECIFIED",
      pluginType: "GEMINI",
    }),
  };

  for (const endpoint of CODE_ASSIST_ENDPOINTS) {
    try {
      const response = await fetch(`${endpoint}/v1internal:loadCodeAssist`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          metadata: {
            ideType: "IDE_UNSPECIFIED",
            platform: "PLATFORM_UNSPECIFIED",
            pluginType: "GEMINI",
          },
        }),
      });

      if (!response.ok) continue;

      const data = (await response.json()) as {
        cloudaicompanionProject?: string | { id?: string };
      };

      if (typeof data.cloudaicompanionProject === "string") {
        return data.cloudaicompanionProject;
      }
      if (data.cloudaicompanionProject?.id) {
        return data.cloudaicompanionProject.id;
      }
    } catch {
      // Try next endpoint
    }
  }

  return DEFAULT_PROJECT_ID;
}

/**
 * Refresh an Antigravity access token
 */
export async function refreshAntigravityToken(refreshToken: string): Promise<{
  accessToken: string;
  expiresAt: number;
}> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Token refresh failed: ${text}`);
  }

  const data = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };

  const accessToken = data.access_token?.trim();
  if (!accessToken) throw new Error("Token refresh returned no access_token");

  const expiresIn = data.expires_in ?? 3600;
  const expiresAt = Date.now() + expiresIn * 1000 - 5 * 60 * 1000;

  return { accessToken, expiresAt };
}

/**
 * Start Antigravity OAuth flow
 */
export async function createAntigravityAuth(
  options: AntigravityAuthOptions
): Promise<AntigravityTokens> {
  const { verifier, challenge } = generatePkce();
  const state = randomBytes(16).toString("hex");
  const authUrl = buildAuthUrl({ challenge, state });

  const isRemote = options.isRemote ?? false;

  let callbackServer: Awaited<ReturnType<typeof startCallbackServer>> | null = null;
  if (!isRemote) {
    try {
      callbackServer = await startCallbackServer({ timeoutMs: 5 * 60 * 1000 });
    } catch {
      callbackServer = null;
    }
  }

  // Manual flow if no callback server
  if (!callbackServer) {
    options.log("Open this URL in your browser:");
    options.log(authUrl);
    options.log("");
    options.log("After signing in, paste the redirect URL here.");

    const input = await options.prompt("Redirect URL: ");
    const url = new URL(input.trim());
    const code = url.searchParams.get("code");
    const returnedState = url.searchParams.get("state");

    if (!code) throw new Error("Missing code in redirect URL");
    if (returnedState !== state) throw new Error("State mismatch");

    const tokens = await exchangeCode({ code, verifier });
    const email = await fetchUserEmail(tokens.access);
    const projectId = await fetchProjectId(tokens.access);

    return {
      accessToken: tokens.access,
      refreshToken: tokens.refresh,
      expiresAt: tokens.expires,
      ...(email !== undefined && { email }),
      projectId,
    };
  }

  // Automatic flow with callback server
  try {
    await options.openUrl(authUrl);
  } catch {
    options.log("Could not open browser automatically.");
    options.log("Please open this URL manually:");
    options.log(authUrl);
  }

  options.log("Waiting for OAuth callback...");

  const callback = await callbackServer.waitForCallback();
  await callbackServer.close();

  const code = callback.searchParams.get("code");
  const returnedState = callback.searchParams.get("state");

  if (!code) throw new Error("Missing code in callback");
  if (returnedState !== state) throw new Error("State mismatch");

  const tokens = await exchangeCode({ code, verifier });
  const email = await fetchUserEmail(tokens.access);
  const projectId = await fetchProjectId(tokens.access);

  return {
    accessToken: tokens.access,
    refreshToken: tokens.refresh,
    expiresAt: tokens.expires,
    ...(email !== undefined && { email }),
    projectId,
  };
}
