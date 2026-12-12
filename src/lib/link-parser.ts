import type { MusicPlatform } from "./types";

export class InvalidMusicLinkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidMusicLinkError";
  }
}

export interface ParsedMusicLink {
  platform: MusicPlatform;
  id?: string;
  canonicalUrl: string;
  isShortLink?: boolean;
}

const SPOTIFY_HOSTS = new Set([
  "open.spotify.com",
  "play.spotify.com",
  "spotify.link",
  "spoti.fi",
]);

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
]);

const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const SPOTIFY_TRACK_ID_RE = /^[A-Za-z0-9]{22}$/;

/**
 * Extracts the first HTTP(S) URL when mobile apps share "Track Name - Artist https://..."
 */
export function extractFirstUrl(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
  if (match) return match[0];
  if (/^(open\.spotify\.com|music\.youtube\.com|www\.youtube\.com|youtube\.com|youtu\.be|spotify\.link)\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

/**
 * Validates and parses Spotify or YouTube / YouTube Music song links.
 */
export function parseMusicLink(rawInput: string): ParsedMusicLink {
  const extracted = extractFirstUrl(rawInput);
  if (!extracted) {
    throw new InvalidMusicLinkError(
      "Cole um link válido do Spotify ou do YouTube / YouTube Music."
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(extracted);
  } catch {
    throw new InvalidMusicLinkError(
      "O texto colado não parece um link válido."
    );
  }

  const host = parsed.hostname.toLowerCase();

  if (SPOTIFY_HOSTS.has(host)) {
    if (host === "spotify.link" || host === "spoti.fi") {
      return {
        platform: "spotify",
        canonicalUrl: parsed.toString(),
        isShortLink: true,
      };
    }

    // Supports /track/{id} and /intl-pt/track/{id}
    const parts = parsed.pathname.split("/").filter(Boolean);
    const trackIdx = parts.indexOf("track");
    const trackId = trackIdx >= 0 ? parts[trackIdx + 1] : undefined;

    if (!trackId || !SPOTIFY_TRACK_ID_RE.test(trackId)) {
      throw new InvalidMusicLinkError(
        "Use o link de uma música específica do Spotify (ex: open.spotify.com/track/...)."
      );
    }

    return {
      platform: "spotify",
      id: trackId,
      canonicalUrl: `https://open.spotify.com/track/${trackId}`,
    };
  }

  if (YOUTUBE_HOSTS.has(host)) {
    let videoId: string | undefined;
    const parts = parsed.pathname.split("/").filter(Boolean);

    if (host === "youtu.be") {
      videoId = parts[0];
    } else if (parsed.pathname === "/watch") {
      videoId = parsed.searchParams.get("v") ?? undefined;
    } else if (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live") {
      videoId = parts[1];
    }

    if (!videoId || !YOUTUBE_VIDEO_ID_RE.test(videoId)) {
      throw new InvalidMusicLinkError(
        "Use o link de uma música/vídeo específico do YouTube ou YouTube Music."
      );
    }

    const isYtMusic = host === "music.youtube.com";
    return {
      platform: "youtube",
      id: videoId,
      canonicalUrl: isYtMusic
        ? `https://music.youtube.com/watch?v=${videoId}`
        : `https://www.youtube.com/watch?v=${videoId}`,
    };
  }

  throw new InvalidMusicLinkError(
    "Apenas links do Spotify ou YouTube / YouTube Music são aceitos."
  );
}

const NOISE_BRACKETS_RE =
  /\s*[\[(](?:official\s*(?:music\s*)?(?:video|audio|lyric\s*video|visualizer)|clipe\s*oficial|vídeo\s*oficial|video\s*oficial|áudio\s*oficial|audio\s*oficial|ao\s*vivo|live|lyrics?|letra|hd|4k|remaster(?:ed)?(?:\s*\d{4})?|explicit|prod\.?\s*by[^\])]+)[\])]/gi;

/**
 * Cleans typical YouTube / YouTube Music video titles and extracts artist + track.
 */
export function cleanYouTubeTitle(
  rawTitle: string,
  channelTitle?: string
): { artist: string; title: string; confident: boolean } {
  let cleaned = rawTitle
    .replace(NOISE_BRACKETS_RE, "")
    .replace(/\s*\|\s*[^|]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  const separators = [" - ", " – ", " — ", " | "];
  for (const sep of separators) {
    const idx = cleaned.indexOf(sep);
    if (idx > 0 && idx < cleaned.length - sep.length) {
      const left = cleaned.slice(0, idx).trim();
      const right = cleaned.slice(idx + sep.length).trim();
      if (left && right) {
        return {
          artist: cleanArtistChannel(left),
          title: stripFeatFromTitle(right),
          confident: true,
        };
      }
    }
  }

  // Handle "Track by Artist" pattern occasionally found in embeds
  const byMatch = cleaned.match(/^(.+?)\s+by\s+(.+)$/i);
  if (byMatch) {
    return {
      artist: cleanArtistChannel(byMatch[2]),
      title: stripFeatFromTitle(byMatch[1]),
      confident: true,
    };
  }

  const fallbackArtist = channelTitle ? cleanArtistChannel(channelTitle) : "";
  cleaned = stripFeatFromTitle(cleaned);

  return {
    artist: fallbackArtist || "Artista desconhecido",
    title: cleaned || rawTitle.trim(),
    confident: Boolean(fallbackArtist && cleaned),
  };
}

function cleanArtistChannel(channel: string): string {
  return channel
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/VEVO$/i, "")
    .replace(/\s*Official$/i, "")
    .trim();
}

function stripFeatFromTitle(title: string): string {
  return title
    .replace(/\s*[\[(](?:feat\.?|ft\.?|part\.?|com)\s+[^\])]+[\])]/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
