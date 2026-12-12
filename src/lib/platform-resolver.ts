import { mapWithConcurrency } from "./audio-preview";
import type { PlaylistTrack } from "./types";

const youtubeCache = new Map<string, { value: string; expiresAt: number }>();
const spotifyCache = new Map<string, { value: string; expiresAt: number }>();
const CACHE_TTL_MS = 1000 * 60 * 60 * 12;

function cacheKey(title: string, artist: string): string {
  return `${artist.trim().toLowerCase()}::${title.trim().toLowerCase()}`;
}

export async function resolveSpotifyTrackUri(
  title: string,
  artist: string,
  accessToken: string
): Promise<string | null> {
  const key = cacheKey(title, artist);
  const cached = spotifyCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const queries = [
    `track:${title} artist:${artist}`,
    `${artist} ${title}`,
  ];

  for (const q of queries) {
    try {
      const url = `https://api.spotify.com/v1/search?q=${encodeURIComponent(
        q
      )}&type=track&limit=3&market=BR`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        tracks?: { items?: Array<{ uri: string; id: string }> };
      };
      const match = data.tracks?.items?.[0];
      if (match?.uri) {
        spotifyCache.set(key, { value: match.uri, expiresAt: Date.now() + CACHE_TTL_MS });
        return match.uri;
      }
    } catch {
      // try next query
    }
  }

  return null;
}

async function resolveYouTubeViaSonglink(track: PlaylistTrack): Promise<string | null> {
  const sourceUrl = track.spotifyId
    ? `https://open.spotify.com/track/${track.spotifyId}`
    : track.deezerId
      ? `https://www.deezer.com/track/${track.deezerId}`
      : null;

  if (!sourceUrl) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(
      `https://api.song.link/v1-alpha.1/links?url=${encodeURIComponent(sourceUrl)}&userCountry=BR`,
      { signal: controller.signal, cache: "no-store" }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      linksByPlatform?: {
        youtube?: { url?: string };
        youtubeMusic?: { url?: string };
      };
    };
    const ytUrl = data.linksByPlatform?.youtubeMusic?.url || data.linksByPlatform?.youtube?.url;
    if (!ytUrl) return null;
    const parsed = new URL(ytUrl);
    return parsed.searchParams.get("v");
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveYouTubeViaSearchApi(
  title: string,
  artist: string,
  userAccessToken?: string
): Promise<string | null> {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!apiKey && !userAccessToken) return null;

  const q = `${artist} - ${title}`;
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    videoCategoryId: "10",
    maxResults: "1",
    q,
  });
  if (apiKey) params.set("key", apiKey);

  const headers: Record<string, string> = {};
  if (!apiKey && userAccessToken) {
    headers.Authorization = `Bearer ${userAccessToken}`;
  }

  try {
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/search?${params.toString()}`,
      { headers, cache: "no-store" }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      items?: Array<{ id?: { videoId?: string } }>;
    };
    return json.items?.[0]?.id?.videoId ?? null;
  } catch {
    return null;
  }
}

/**
 * Resolves a track's YouTube videoId on demand (during export/quick-queue),
 * trying Songlink (0 YouTube quota) first before YouTube Data API search.list.
 */
export async function resolveYouTubeVideoId(
  track: PlaylistTrack,
  userAccessToken?: string
): Promise<string | null> {
  if (track.youtubeId) return track.youtubeId;

  const key = cacheKey(track.title, track.artist);
  const cached = youtubeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const viaSonglink = await resolveYouTubeViaSonglink(track);
  if (viaSonglink) {
    youtubeCache.set(key, { value: viaSonglink, expiresAt: Date.now() + CACHE_TTL_MS });
    return viaSonglink;
  }

  const viaSearch = await resolveYouTubeViaSearchApi(track.title, track.artist, userAccessToken);
  if (viaSearch) {
    youtubeCache.set(key, { value: viaSearch, expiresAt: Date.now() + CACHE_TTL_MS });
    return viaSearch;
  }

  return null;
}

export async function resolveYouTubeVideoIds(
  tracks: PlaylistTrack[],
  userAccessToken?: string
): Promise<Array<{ track: PlaylistTrack; videoId: string | null }>> {
  return mapWithConcurrency(tracks, 4, async (track) => ({
    track,
    videoId: await resolveYouTubeVideoId(track, userAccessToken),
  }));
}
