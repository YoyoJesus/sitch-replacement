import { json } from "@sveltejs/kit";
import { env } from "$env/dynamic/private";
import type { RequestHandler } from "./$types";

export const prerender = false;

type SpotifyTrack = {
  id: string | null;
  name: string;
  artists: { name: string }[];
  album: { images: { url: string; width: number | null }[] };
  external_urls: { spotify?: string };
};

const API = "https://api.spotify.com/v1";
let token: { value: string; expires: number } | null = null;

async function accessToken(): Promise<string> {
  if (token && token.expires > Date.now()) return token.value;
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      authorization: `Basic ${btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`)}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: env.SPOTIFY_REFRESH_TOKEN ?? "" }),
  });
  if (!res.ok) throw new Error(`Spotify token refresh failed with ${res.status}`);
  const data: { access_token: string; expires_in: number } = await res.json();
  token = { value: data.access_token, expires: Date.now() + (data.expires_in - 60) * 1000 };
  return token.value;
}

export const GET: RequestHandler = async ({ setHeaders }) => {
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET || !env.SPOTIFY_REFRESH_TOKEN)
    return json(null, { status: 503 });

  let track: SpotifyTrack | undefined;
  let nowPlaying = false;
  try {
    const headers = { authorization: `Bearer ${await accessToken()}` };
    const current = await fetch(`${API}/me/player/currently-playing`, { headers });
    if (current.status === 200) {
      const data: { is_playing: boolean; item: SpotifyTrack | null } = await current.json();
      // Podcasts and local files come back without a usable track id.
      if (data.is_playing && data.item?.id) [track, nowPlaying] = [data.item, true];
    }
    if (!track) {
      const recent = await fetch(`${API}/me/player/recently-played?limit=1`, { headers });
      if (!recent.ok) return json(null, { status: 502 });
      const data: { items: { track: SpotifyTrack }[] } = await recent.json();
      track = data.items[0]?.track;
    }
  } catch (err) {
    console.error(err);
    return json(null, { status: 502 });
  }
  if (!track) return json(null, { status: 404 });

  setHeaders({ "cache-control": "public, s-maxage=30, stale-while-revalidate=60" });

  // Spotify lists images largest first; 300px is the middle size.
  const images = track.album.images;
  return json({
    name: track.name,
    artist: track.artists.map((a) => a.name).join(", "),
    url: track.external_urls.spotify ?? "https://open.spotify.com/",
    image: (images.find((img) => (img.width ?? 0) <= 300) ?? images[0])?.url ?? null,
    nowPlaying,
  });
};
