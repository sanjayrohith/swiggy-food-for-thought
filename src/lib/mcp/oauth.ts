import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import type { OAuthClientInformationMixed, OAuthClientMetadata, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import { kvDelete, kvGet, kvSet } from "@/lib/db";

/**
 * OAuth 2.1 + PKCE provider for the Swiggy MCP, persisted server-side in SQLite (kv table).
 * The MCP SDK drives discovery (RFC 8414/9728), Dynamic Client Registration (RFC 7591) and PKCE.
 */
export function appUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

const K = {
  client: "oauth:client_info",
  tokens: "oauth:tokens",
  verifier: "oauth:code_verifier",
  authUrl: "oauth:authorization_url",
  state: "oauth:state",
} as const;

export class SqliteOAuthProvider implements OAuthClientProvider {
  get redirectUrl(): string {
    return `${appUrl()}/api/mcp/callback`;
  }
  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: "MessMate (local dev)",
      redirect_uris: [this.redirectUrl],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: "mcp:tools",
    };
  }
  state(): string {
    const s = crypto.randomUUID();
    kvSet(K.state, s);
    return s;
  }
  clientInformation(): OAuthClientInformationMixed | undefined {
    return kvGet<OAuthClientInformationMixed>(K.client);
  }
  saveClientInformation(info: OAuthClientInformationMixed): void {
    kvSet(K.client, info);
  }
  tokens(): OAuthTokens | undefined {
    return kvGet<OAuthTokens>(K.tokens);
  }
  saveTokens(tokens: OAuthTokens): void {
    kvSet(K.tokens, tokens);
  }
  redirectToAuthorization(url: URL): void {
    // Server-side: we can't redirect here; the /api/mcp/connect route reads this and redirects the browser.
    kvSet(K.authUrl, url.toString());
  }
  saveCodeVerifier(v: string): void {
    kvSet(K.verifier, v);
  }
  codeVerifier(): string {
    const v = kvGet<string>(K.verifier);
    if (!v) throw new Error("No PKCE code verifier saved — restart the Connect Swiggy flow.");
    return v;
  }
  invalidateCredentials(scope: "all" | "client" | "tokens" | "verifier" | "discovery"): void {
    if (scope === "all" || scope === "tokens") kvDelete(K.tokens);
    if (scope === "all" || scope === "client") kvDelete(K.client);
    if (scope === "all" || scope === "verifier") kvDelete(K.verifier);
  }
}

export function pendingAuthorizationUrl(): string | undefined {
  return kvGet<string>(K.authUrl);
}
export function expectedState(): string | undefined {
  return kvGet<string>(K.state);
}
export function hasLiveTokens(): boolean {
  return Boolean(kvGet<OAuthTokens>(K.tokens)?.access_token);
}
export function clearLiveAuth(): void {
  for (const k of Object.values(K)) kvDelete(k);
}

/**
 * Swiggy's /auth/token expects a JSON body (docs: start/authenticate.md) while the MCP SDK sends
 * application/x-www-form-urlencoded. This fetch wrapper converts token requests to JSON.
 */
export const swiggyFetch: typeof fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  if (/\/auth\/token\b/.test(url) && init?.body instanceof URLSearchParams) {
    const body = Object.fromEntries(init.body.entries());
    const headers = new Headers(init.headers);
    headers.set("Content-Type", "application/json");
    return fetch(input, { ...init, headers, body: JSON.stringify(body) });
  }
  return fetch(input, init);
};
