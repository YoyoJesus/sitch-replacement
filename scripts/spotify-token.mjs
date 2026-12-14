// One-time helper: signs you in to Spotify and prints a refresh token for SPOTIFY_REFRESH_TOKEN.
// Usage: SPOTIFY_CLIENT_ID=... SPOTIFY_CLIENT_SECRET=... node scripts/spotify-token.mjs
// Add http://127.0.0.1:8888/callback as a Redirect URI in the Spotify app settings first.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";

const { SPOTIFY_CLIENT_ID: id, SPOTIFY_CLIENT_SECRET: secret } = process.env;
if (!id || !secret) {
  console.error("Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET.");
  process.exit(1);
}

const redirect = "http://127.0.0.1:8888/callback";
const state = randomBytes(16).toString("hex");
const scope = "user-read-currently-playing user-read-recently-played user-top-read";
const authorize = `https://accounts.spotify.com/authorize?${new URLSearchParams({ response_type: "code", client_id: id, scope, redirect_uri: redirect, state })}`;

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", redirect);
  if (url.pathname !== "/callback") return res.writeHead(404).end();
  const code = url.searchParams.get("code");
  if (!code || url.searchParams.get("state") !== state) {
    res.writeHead(400).end("Sign-in failed or was cancelled.");
    return server.close();
  }
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirect }),
  });
  const data = await response.json();
  if (!response.ok || !data.refresh_token) {
    console.error("Token exchange failed:", data.error_description ?? data.error ?? response.status);
    res.writeHead(500).end("Token exchange failed. Check the terminal.");
  } else {
    console.log(`\nSPOTIFY_REFRESH_TOKEN=${data.refresh_token}\n`);
    res.writeHead(200).end("Done. You can close this tab and return to the terminal.");
  }
  server.close();
});

server.listen(8888, "127.0.0.1", () => console.log(`Open this URL to sign in:\n\n${authorize}\n`));
