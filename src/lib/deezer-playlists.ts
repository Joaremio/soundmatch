import { normalizeKey, trackSignature } from "./recommendation-filter";

export interface PlaylistCoOccurrenceCandidate {
  title: string;
  artist: string;
  playlistHits: number;
  deezerId?: string;
  coverUrl?: string;
  previewUrl?: string;
  album?: string;
  durationMs?: number;
}

interface DeezerPlaylistSearchItem {
  id?: number | string;
  title?: string;
  nb_tracks?: number;
}

interface DeezerPlaylistTrack {
  id?: number | string;
  title?: string;
  preview?: string;
  duration?: number;
  artist?: { name?: string };
  album?: { title?: string; cover_big?: string; cover_medium?: string };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4000): Promise<T | null> {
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

function isSingleArtistCollectionTitle(playlistTitle: string, primaryArtist: string): boolean {
  const normPl = normalizeKey(playlistTitle);
  const normAr = normalizeKey(primaryArtist);
  if (!normPl || !normAr) return false;
  if (
    normPl.includes(`this is ${normAr}`) ||
    normPl.includes(`best of ${normAr}`) ||
    normPl.includes(`100 ${normAr}`) ||
    normPl === normAr
  ) {
    return true;
  }
  return false;
}

/**
 * Discovers tracks that real users place alongside the exact seed song
 * in public Deezer playlists (excluding single-artist discographies and giant catch-all lists).
 */
export async function getDeezerPlaylistCoOccurrences(
  seedArtist: string,
  seedTitle: string,
  limit = 40
): Promise<PlaylistCoOccurrenceCandidate[]> {
  try {
    const primaryArtist =
      seedArtist.split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0]?.trim() || seedArtist.trim();
    const cleanTitle = seedTitle.replace(/\s*[\[(][^\])]*[\])]/g, "").trim() || seedTitle;

    const searchQueries = [
      `${primaryArtist} ${cleanTitle}`,
      cleanTitle,
    ];

    const playlistMap = new Map<string, DeezerPlaylistSearchItem>();

    for (const q of searchQueries) {
      const res = await fetchJsonWithTimeout<{ data?: DeezerPlaylistSearchItem[] }>(
        `https://api.deezer.com/search/playlist?q=${encodeURIComponent(q)}&limit=10`
      );
      for (const pl of res?.data ?? []) {
        if (!pl.id) continue;
        const count = pl.nb_tracks ?? 0;
        if (count < 8 || count > 220) continue;
        if (isSingleArtistCollectionTitle(pl.title ?? "", primaryArtist)) continue;
        playlistMap.set(String(pl.id), pl);
      }
      if (playlistMap.size >= 5) break;
    }

    const selectedPlaylists = Array.from(playlistMap.values()).slice(0, 5);
    if (selectedPlaylists.length === 0) return [];

    const trackBatches = await Promise.all(
      selectedPlaylists.map((pl) =>
        fetchJsonWithTimeout<{ data?: DeezerPlaylistTrack[] }>(
          `https://api.deezer.com/playlist/${pl.id}/tracks?limit=100`
        )
      )
    );

    const normSeedTitle = normalizeKey(cleanTitle);
    const normSeedArtist = normalizeKey(primaryArtist);
    const accumulator = new Map<string, PlaylistCoOccurrenceCandidate>();

    for (const batch of trackBatches) {
      const items = batch?.data ?? [];
      if (items.length < 5) continue;

      let seedArtistCount = 0;
      let hasExactSeed = false;

      for (const item of items) {
        const tNorm = normalizeKey(item.title ?? "");
        const aNorm = normalizeKey(item.artist?.name ?? "");
        const artistMatch =
          Boolean(normSeedArtist) &&
          (aNorm.includes(normSeedArtist) || normSeedArtist.includes(aNorm));
        if (artistMatch) {
          seedArtistCount++;
          if (
            normSeedTitle &&
            (tNorm === normSeedTitle || tNorm.includes(normSeedTitle))
          ) {
            hasExactSeed = true;
          }
        }
      }

      // Skip discography playlists (>55% same artist) or unrelated playlists
      if (seedArtistCount / items.length > 0.55) continue;
      if (!hasExactSeed && seedArtistCount === 0) continue;

      const weight = hasExactSeed ? 2 : 1;

      for (const item of items) {
        const title = item.title?.trim();
        const artist = item.artist?.name?.trim();
        if (!title || !artist) continue;

        const sig = trackSignature(title, artist);
        const existing = accumulator.get(sig);
        if (existing) {
          existing.playlistHits += weight;
          if (!existing.previewUrl && item.preview) {
            existing.previewUrl = item.preview;
          }
          if (!existing.coverUrl) {
            existing.coverUrl =
              item.album?.cover_big || item.album?.cover_medium || undefined;
          }
        } else {
          accumulator.set(sig, {
            title,
            artist,
            playlistHits: weight,
            deezerId: item.id ? String(item.id) : undefined,
            coverUrl: item.album?.cover_big || item.album?.cover_medium || undefined,
            previewUrl: item.preview || undefined,
            album: item.album?.title || undefined,
            durationMs: item.duration ? Number(item.duration) * 1000 : undefined,
          });
        }
      }
    }

    return Array.from(accumulator.values())
      .sort((a, b) => b.playlistHits - a.playlistHits)
      .slice(0, limit);
  } catch {
    return [];
  }
}
