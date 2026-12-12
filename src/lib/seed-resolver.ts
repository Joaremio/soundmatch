import { enrichTrackPreview } from "./audio-preview";
import { refineYouTubeSeedMetadata } from "./gemini";
import { cleanYouTubeTitle, InvalidMusicLinkError, parseMusicLink } from "./link-parser";
import type { MusicPlatform } from "./types";

export interface ResolvedSeedMetadata {
  title: string;
  artist: string;
  source: MusicPlatform;
  sourceUrl: string;
  coverUrl?: string;
  spotifyId?: string;
  youtubeId?: string;
}

let cachedAppToken: { token: string; expiresAt: number } | null = null;

export async function getSpotifyClientCredentialsToken(): Promise<string | null> {
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;

  if (cachedAppToken && Date.now() < cachedAppToken.expiresAt - 30_000) {
    return cachedAppToken.token;
  }

  try {
    const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const res = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ grant_type: "client_credentials" }),
      cache: "no-store",
    });

    if (!res.ok) return null;
    const json = (await res.json()) as { access_token: string; expires_in: number };
    cachedAppToken = {
      token: json.access_token,
      expiresAt: Date.now() + json.expires_in * 1000,
    };
    return cachedAppToken.token;
  } catch {
    return null;
  }
}

async function expandShortSpotifyLink(url: string): Promise<string> {
  try {
    const res = await fetch(url, { method: "GET", redirect: "follow", cache: "no-store" });
    const finalUrl = res.url;
    const parsed = new URL(finalUrl);
    if (!parsed.hostname.toLowerCase().endsWith("spotify.com")) {
      throw new InvalidMusicLinkError("Link encurtado não aponta para o Spotify.");
    }
    return finalUrl;
  } catch (err) {
    if (err instanceof InvalidMusicLinkError) throw err;
    throw new InvalidMusicLinkError("Não foi possível abrir o link encurtado do Spotify.");
  }
}

async function resolveSpotifySeed(trackId: string, canonicalUrl: string): Promise<ResolvedSeedMetadata> {
  const token = await getSpotifyClientCredentialsToken();
  if (token) {
    const res = await fetch(`https://api.spotify.com/v1/tracks/${trackId}?market=BR`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (res.ok) {
      const data = (await res.json()) as {
        name: string;
        artists: Array<{ name: string }>;
        album?: { images?: Array<{ url: string }> };
      };
      return {
        title: data.name,
        artist: data.artists.map((a) => a.name).join(", "),
        source: "spotify",
        sourceUrl: canonicalUrl,
        coverUrl: data.album?.images?.[0]?.url,
        spotifyId: trackId,
      };
    }
  }

  // Fallback 1: Songlink / Odesli public metadata
  try {
    const songlinkRes = await fetch(
      `https://api.song.link/v1-alpha.1/links?url=${encodeURIComponent(canonicalUrl)}`,
      { cache: "no-store" }
    );
    if (songlinkRes.ok) {
      const json = (await songlinkRes.json()) as {
        entitiesByUniqueId?: Record<
          string,
          { title?: string; artistName?: string; thumbnailUrl?: string; id?: string }
        >;
      };
      const entity = Object.values(json.entitiesByUniqueId ?? {}).find(
        (e) => e.title && e.artistName
      );
      if (entity?.title && entity?.artistName) {
        return {
          title: entity.title,
          artist: entity.artistName,
          source: "spotify",
          sourceUrl: canonicalUrl,
          coverUrl: entity.thumbnailUrl,
          spotifyId: trackId,
        };
      }
    }
  } catch {
    // ignore fallback failure
  }

  // Fallback 2: Scrape public Spotify track page meta/title (always has artist + title)
  try {
    const htmlRes = await fetch(canonicalUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; SoundMatch/1.0)",
        "Accept-Language": "en-US,en;q=0.9",
      },
      cache: "no-store",
    });
    if (htmlRes.ok) {
      const html = await htmlRes.text();
      const ogTitle = html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i)?.[1];
      const ogDesc = html.match(/<meta\s+property="og:description"\s+content="([^"]+)"/i)?.[1];
      const ogImage = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i)?.[1];
      const pageTitle = html.match(/<title>([^<]+)<\/title>/i)?.[1];

      const decodeHtml = (s: string) =>
        s
          .replace(/&amp;/g, "&")
          .replace(/&#x27;|&#39;/g, "'")
          .replace(/&quot;/g, '"');

      // Format: "Taylor Swift · Cruel Summer · Song · 2019"
      if (ogTitle && ogDesc && ogDesc.includes(" · ")) {
        const artistFromDesc = decodeHtml(ogDesc.split(" · ")[0] ?? "").trim();
        const titleFromOg = decodeHtml(ogTitle).trim();
        if (titleFromOg && artistFromDesc) {
          return {
            title: titleFromOg,
            artist: artistFromDesc,
            source: "spotify",
            sourceUrl: canonicalUrl,
            coverUrl: ogImage,
            spotifyId: trackId,
          };
        }
      }

      // Format: "Cruel Summer - song and lyrics by Taylor Swift | Spotify"
      if (pageTitle) {
        const cleanPageTitle = decodeHtml(pageTitle);
        const m = cleanPageTitle.match(
          /^(.+?)\s+-\s+(?:song(?: and lyrics)?|música(?: e letra)?)\s+(?:by|de)\s+(.+?)\s*\|\s*Spotify/i
        );
        if (m?.[1] && m?.[2]) {
          return {
            title: m[1].trim(),
            artist: m[2].trim(),
            source: "spotify",
            sourceUrl: canonicalUrl,
            coverUrl: ogImage,
            spotifyId: trackId,
          };
        }
      }
    }
  } catch {
    // ignore HTML fallback failure
  }

  // Fallback 3: Spotify oEmbed + Deezer lookup when oEmbed lacks artist
  const oembedRes = await fetch(
    `https://open.spotify.com/oembed?url=${encodeURIComponent(canonicalUrl)}`,
    { cache: "no-store" }
  );
  if (oembedRes.ok) {
    const oembed = (await oembedRes.json()) as { title?: string; thumbnail_url?: string };
    if (oembed.title) {
      const parts = oembed.title.split(" - ");
      const title = parts[0]?.trim() || oembed.title;
      let artist = parts.slice(1).join(" - ").trim();

      if (!artist) {
        const dzRes = await fetch(
          `https://api.deezer.com/search?q=${encodeURIComponent(`track:"${title}"`)}&limit=3`,
          { cache: "no-store" }
        );
        if (dzRes.ok) {
          const dzJson = (await dzRes.json()) as {
            data?: Array<{ artist?: { name?: string } }>;
          };
          artist = dzJson.data?.[0]?.artist?.name?.trim() || "";
        }
      }

      if (artist) {
        return {
          title,
          artist,
          source: "spotify",
          sourceUrl: canonicalUrl,
          coverUrl: oembed.thumbnail_url,
          spotifyId: trackId,
        };
      }
    }
  }

  throw new InvalidMusicLinkError(
    "Não conseguimos ler os dados dessa música do Spotify. Verifique se o link é de uma faixa válida."
  );
}

async function resolveYouTubeSeed(videoId: string, canonicalUrl: string): Promise<ResolvedSeedMetadata> {
  let rawTitle: string | undefined;
  let channelTitle: string | undefined;
  let coverUrl: string | undefined = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  const ytApiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (ytApiKey) {
    try {
      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(
          videoId
        )}&key=${encodeURIComponent(ytApiKey)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const json = (await res.json()) as {
          items?: Array<{
            snippet?: {
              title?: string;
              channelTitle?: string;
              thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
            };
          }>;
        };
        const snippet = json.items?.[0]?.snippet;
        if (snippet?.title) {
          rawTitle = snippet.title;
          channelTitle = snippet.channelTitle;
          coverUrl =
            snippet.thumbnails?.high?.url || snippet.thumbnails?.medium?.url || coverUrl;
        }
      }
    } catch {
      // fallback to oEmbed
    }
  }

  if (!rawTitle) {
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(
          `https://www.youtube.com/watch?v=${videoId}`
        )}&format=json`,
        { cache: "no-store" }
      );
      if (oembedRes.ok) {
        const oembed = (await oembedRes.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        rawTitle = oembed.title;
        channelTitle = oembed.author_name;
        coverUrl = oembed.thumbnail_url || coverUrl;
      }
    } catch {
      // ignore
    }
  }

  if (!rawTitle) {
    throw new InvalidMusicLinkError(
      "Não foi possível ler os dados desse vídeo do YouTube/YouTube Music."
    );
  }

  const cleaned = cleanYouTubeTitle(rawTitle, channelTitle);
  let artist = cleaned.artist;
  let title = cleaned.title;

  if (!cleaned.confident || artist === "Artista desconhecido") {
    const refined = await refineYouTubeSeedMetadata(rawTitle, channelTitle);
    if (refined) {
      artist = refined.artist;
      title = refined.title;
    }
  }

  // Try grabbing an even cleaner square album art from Deezer/iTunes if available
  const media = await enrichTrackPreview(title, artist);
  return {
    title,
    artist,
    source: "youtube",
    sourceUrl: canonicalUrl,
    coverUrl: media.coverUrl || coverUrl,
    youtubeId: videoId,
  };
}

export async function resolveSeedFromInput(rawInput: string): Promise<ResolvedSeedMetadata> {
  let parsed = parseMusicLink(rawInput);
  if (parsed.isShortLink && parsed.platform === "spotify") {
    const expanded = await expandShortSpotifyLink(parsed.canonicalUrl);
    parsed = parseMusicLink(expanded);
  }

  if (parsed.platform === "spotify" && parsed.id) {
    return resolveSpotifySeed(parsed.id, parsed.canonicalUrl);
  }

  if (parsed.platform === "youtube" && parsed.id) {
    return resolveYouTubeSeed(parsed.id, parsed.canonicalUrl);
  }

  throw new InvalidMusicLinkError("Link de música não reconhecido.");
}
