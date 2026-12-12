import { normalizeKey, trackSignature } from "./recommendation-filter";
import type { SeedAudioProfile } from "./types";

export interface SimilarTrackCandidate {
  title: string;
  artist: string;
  deezerId?: string;
  coverUrl?: string;
  previewUrl?: string;
  album?: string;
  durationMs?: number;
}

export interface TrackAudioDetails {
  bpm?: number;
  gain?: number;
  releaseYear?: number;
  artistId?: string;
  albumId?: string;
}

export interface DeezerSeedAndSimilarResult {
  candidates: SimilarTrackCandidate[];
  seedGenres: string[];
  seedProfile: SeedAudioProfile;
  artistId: string | null;
  relatedArtistKeys: Set<string>;
}

interface DeezerTrackItem {
  id?: number | string;
  title?: string;
  preview?: string;
  duration?: number;
  bpm?: number;
  gain?: number;
  release_date?: string;
  artist?: { id?: number | string; name?: string };
  album?: { id?: number | string; title?: string; cover_big?: string; cover_medium?: string };
}

interface DeezerArtistItem {
  id?: number | string;
  name?: string;
}

interface DeezerAlbumResponse {
  release_date?: string;
  genres?: {
    data?: Array<{ name?: string }>;
  };
}

const REJECT_SEED_NOISE_RE =
  /\b(karaoke|tribute|cover|8-bit|lullaby|sped\s*up|slowed|reverb|instrumental)\b/i;

const trackDetailsCache = new Map<string, { value: TrackAudioDetails | null; expiresAt: number }>();
const DETAILS_TTL_MS = 1000 * 60 * 60 * 12;

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function parseReleaseYear(releaseDate?: string): number | undefined {
  if (!releaseDate) return undefined;
  const year = Number(releaseDate.slice(0, 4));
  if (Number.isInteger(year) && year >= 1920 && year <= 2035) return year;
  return undefined;
}

export async function getDeezerTrackDetails(
  deezerId: string
): Promise<TrackAudioDetails | null> {
  const cached = trackDetailsCache.get(deezerId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const data = await fetchJsonWithTimeout<DeezerTrackItem>(
    `https://api.deezer.com/track/${encodeURIComponent(deezerId)}`,
    3500
  );

  if (!data || !data.id) {
    trackDetailsCache.set(deezerId, { value: null, expiresAt: Date.now() + DETAILS_TTL_MS });
    return null;
  }

  const details: TrackAudioDetails = {
    bpm: typeof data.bpm === "number" && data.bpm > 0 ? data.bpm : undefined,
    gain: typeof data.gain === "number" ? data.gain : undefined,
    releaseYear: parseReleaseYear(data.release_date),
    artistId: data.artist?.id ? String(data.artist.id) : undefined,
    albumId: data.album?.id ? String(data.album.id) : undefined,
  };

  trackDetailsCache.set(deezerId, {
    value: details,
    expiresAt: Date.now() + DETAILS_TTL_MS,
  });
  return details;
}

function scoreSeedCandidate(
  seedTitle: string,
  seedArtist: string,
  candTitle: string,
  candArtist: string
): number {
  const normSeedTitle = normalizeKey(seedTitle);
  const normSeedArtist = normalizeKey(seedArtist);
  const normCandTitle = normalizeKey(candTitle);
  const normCandArtist = normalizeKey(candArtist);

  if (!REJECT_SEED_NOISE_RE.test(seedTitle) && REJECT_SEED_NOISE_RE.test(candTitle)) {
    return -100;
  }

  let score = 0;
  if (normSeedTitle && normCandTitle) {
    if (normSeedTitle === normCandTitle) score += 55;
    else if (normCandTitle.includes(normSeedTitle) || normSeedTitle.includes(normCandTitle)) {
      score += 35;
    }
  }

  if (normSeedArtist && normCandArtist) {
    if (normSeedArtist === normCandArtist) score += 55;
    else if (normCandArtist.includes(normSeedArtist) || normSeedArtist.includes(normCandArtist)) {
      score += 35;
    }
  }

  return score;
}

async function resolveDeezerSeedInfo(
  artist: string,
  track: string
): Promise<{ trackId: string | null; artistId: string | null; albumId: string | null }> {
  const primaryArtist = artist.split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0]?.trim() || artist;
  const cleanTrack = track.replace(/\s*[\[(][^\])]*[\])]/g, "").trim() || track;

  const queries = [
    `artist:"${primaryArtist}" track:"${cleanTrack}"`,
    `${primaryArtist} ${cleanTrack}`,
  ];

  let bestItem: DeezerTrackItem | null = null;
  let bestScore = -1;

  for (const q of queries) {
    const trackSearch = await fetchJsonWithTimeout<{ data?: DeezerTrackItem[] }>(
      `https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=8`
    );
    for (const item of trackSearch?.data ?? []) {
      if (!item.artist?.id) continue;
      const s = scoreSeedCandidate(
        cleanTrack,
        primaryArtist,
        item.title ?? "",
        item.artist?.name ?? ""
      );
      if (s > bestScore) {
        bestScore = s;
        bestItem = item;
      }
    }
    if (bestScore >= 70) break;
  }

  if (bestItem?.artist?.id && bestScore >= 45) {
    return {
      trackId: bestItem.id ? String(bestItem.id) : null,
      artistId: String(bestItem.artist.id),
      albumId: bestItem.album?.id ? String(bestItem.album.id) : null,
    };
  }

  const artistSearch = await fetchJsonWithTimeout<{ data?: DeezerArtistItem[] }>(
    `https://api.deezer.com/search/artist?q=${encodeURIComponent(primaryArtist)}&limit=5`
  );
  const normPrimary = normalizeKey(primaryArtist);
  const matchedArtist =
    artistSearch?.data?.find((a) => normalizeKey(a.name ?? "") === normPrimary) ??
    artistSearch?.data?.[0];

  return {
    trackId: null,
    artistId: matchedArtist?.id ? String(matchedArtist.id) : null,
    albumId: null,
  };
}

function mapDeezerItem(item: DeezerTrackItem): SimilarTrackCandidate | null {
  const title = item.title?.trim();
  const artist = item.artist?.name?.trim();
  if (!title || !artist) return null;

  return {
    title,
    artist,
    deezerId: item.id ? String(item.id) : undefined,
    coverUrl: item.album?.cover_big || item.album?.cover_medium || undefined,
    previewUrl: item.preview || undefined,
    album: item.album?.title || undefined,
    durationMs: item.duration ? Number(item.duration) * 1000 : undefined,
  };
}

/**
 * Resolves exact Deezer seed track audio profile (BPM, gain, release year, genres)
 * plus related artists and artist radio tracks.
 */
export async function getDeezerSeedAndSimilar(
  artist: string,
  track: string,
  options?: { limit?: number; deep?: boolean }
): Promise<DeezerSeedAndSimilarResult> {
  const limit = options?.limit ?? 60;
  const deep = options?.deep ?? false;

  try {
    const { trackId, artistId, albumId } = await resolveDeezerSeedInfo(artist, track);
    if (!artistId) {
      return {
        candidates: [],
        seedGenres: [],
        seedProfile: { genres: [] },
        artistId: null,
        relatedArtistKeys: new Set(),
      };
    }

    const [seedTrackDetails, radioRes, relatedRes, albumRes] = await Promise.all([
      trackId ? getDeezerTrackDetails(trackId) : Promise.resolve(null),
      fetchJsonWithTimeout<{ data?: DeezerTrackItem[] }>(
        `https://api.deezer.com/artist/${artistId}/radio?limit=40`
      ),
      fetchJsonWithTimeout<{ data?: DeezerArtistItem[] }>(
        `https://api.deezer.com/artist/${artistId}/related?limit=20`
      ),
      albumId
        ? fetchJsonWithTimeout<DeezerAlbumResponse>(
            `https://api.deezer.com/album/${albumId}`
          )
        : Promise.resolve(null),
    ]);

    const seedGenres = (albumRes?.genres?.data ?? [])
      .map((g) => g.name?.trim())
      .filter((name): name is string => Boolean(name));

    const seedProfile: SeedAudioProfile = {
      bpm: seedTrackDetails?.bpm,
      gain: seedTrackDetails?.gain,
      releaseYear:
        seedTrackDetails?.releaseYear ?? parseReleaseYear(albumRes?.release_date),
      genres: seedGenres,
    };

    const relatedArtistKeys = new Set<string>();
    const relatedIds: string[] = [];
    for (const rel of relatedRes?.data ?? []) {
      if (rel.id) relatedIds.push(String(rel.id));
      if (rel.name) relatedArtistKeys.add(normalizeKey(rel.name));
    }

    const targetRelated = deep ? relatedIds.slice(6, 18) : relatedIds.slice(0, 10);

    const [relatedTopBatches, deepRadioBatches] = await Promise.all([
      Promise.all(
        targetRelated.map((relId) =>
          fetchJsonWithTimeout<{ data?: DeezerTrackItem[] }>(
            `https://api.deezer.com/artist/${relId}/top?limit=4`
          )
        )
      ),
      deep
        ? Promise.all(
            relatedIds.slice(0, 2).map((relId) =>
              fetchJsonWithTimeout<{ data?: DeezerTrackItem[] }>(
                `https://api.deezer.com/artist/${relId}/radio?limit=20`
              )
            )
          )
        : Promise.resolve([]),
    ]);

    const radioTracks = (radioRes?.data ?? [])
      .map(mapDeezerItem)
      .filter((x): x is SimilarTrackCandidate => Boolean(x));

    const relatedTracks: SimilarTrackCandidate[] = [];
    for (const batch of [...relatedTopBatches, ...deepRadioBatches]) {
      for (const item of batch?.data ?? []) {
        const mapped = mapDeezerItem(item);
        if (mapped) relatedTracks.push(mapped);
      }
    }

    const merged: SimilarTrackCandidate[] = [];
    const seen = new Set<string>();
    const maxLen = Math.max(radioTracks.length, relatedTracks.length);

    const tryPush = (candidate?: SimilarTrackCandidate) => {
      if (!candidate) return;
      const sig = trackSignature(candidate.title, candidate.artist);
      if (seen.has(sig)) return;
      seen.add(sig);
      merged.push(candidate);
    };

    for (let i = 0; i < maxLen; i++) {
      tryPush(radioTracks[i]);
      tryPush(relatedTracks[i]);
    }

    return {
      candidates: merged.slice(0, limit),
      seedGenres,
      seedProfile,
      artistId,
      relatedArtistKeys,
    };
  } catch {
    return {
      candidates: [],
      seedGenres: [],
      seedProfile: { genres: [] },
      artistId: null,
      relatedArtistKeys: new Set(),
    };
  }
}

export async function getDeezerSimilarTracks(
  artist: string,
  track: string,
  limit = 35
): Promise<SimilarTrackCandidate[]> {
  const res = await getDeezerSeedAndSimilar(artist, track, { limit });
  return res.candidates;
}
