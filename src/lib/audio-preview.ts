import type { SimilarTrackCandidate } from "./deezer-similar";
import { normalizeKey, trackSignature } from "./recommendation-filter";
import type { PlaylistTrack, RawCandidate } from "./types";

interface DeezerSearchItem {
  id: number;
  title: string;
  preview?: string;
  duration?: number;
  artist?: { name?: string };
  album?: { title?: string; cover_big?: string; cover_medium?: string };
}

interface ItunesSearchItem {
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  previewUrl?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
}

const REJECT_VERSION_RE = /\b(karaoke|tribute|instrumental\s+cover|ringtone|8-bit|lullaby)\b/i;

export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (true) {
      const idx = nextIndex++;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

function scoreMatch(
  targetTitle: string,
  targetArtist: string,
  candidateTitle: string,
  candidateArtist: string
): number {
  if (REJECT_VERSION_RE.test(candidateTitle)) return -100;

  const t1 = normalizeKey(targetTitle);
  const a1 = normalizeKey(targetArtist);
  const t2 = normalizeKey(candidateTitle);
  const a2 = normalizeKey(candidateArtist);

  let score = 0;
  if (t1 && t2) {
    if (t1 === t2) score += 50;
    else if (t2.includes(t1) || t1.includes(t2)) score += 30;
  }
  if (a1 && a2) {
    if (a1 === a2) score += 50;
    else if (a2.includes(a1) || a1.includes(a2)) score += 30;
  }
  return score;
}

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

async function searchDeezer(title: string, artist: string): Promise<Partial<PlaylistTrack> | null> {
  const queries = [
    `artist:"${artist}" track:"${title}"`,
    `${artist} ${title}`,
  ];

  for (const q of queries) {
    const url = `https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=5`;
    const data = await fetchJsonWithTimeout<{ data?: DeezerSearchItem[] }>(url);
    const items = data?.data;
    if (!items || items.length === 0) continue;

    let bestItem: DeezerSearchItem | null = null;
    let bestScore = -1;

    for (const item of items) {
      const s = scoreMatch(title, artist, item.title ?? "", item.artist?.name ?? "");
      const previewBonus = item.preview ? 5 : 0;
      if (s + previewBonus > bestScore) {
        bestScore = s + previewBonus;
        bestItem = item;
      }
    }

    if (bestItem && bestScore >= 25) {
      return {
        album: bestItem.album?.title,
        coverUrl: bestItem.album?.cover_big || bestItem.album?.cover_medium,
        previewUrl: bestItem.preview || undefined,
        previewSource: bestItem.preview ? "deezer" : undefined,
        durationMs: bestItem.duration ? bestItem.duration * 1000 : undefined,
        deezerId: String(bestItem.id),
      };
    }
  }

  return null;
}

async function searchItunes(title: string, artist: string): Promise<Partial<PlaylistTrack> | null> {
  const term = `${artist} ${title}`;
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=5&country=BR`;
  const data = await fetchJsonWithTimeout<{ results?: ItunesSearchItem[] }>(url);
  const items = data?.results;
  if (!items || items.length === 0) return null;

  let bestItem: ItunesSearchItem | null = null;
  let bestScore = -1;

  for (const item of items) {
    const s = scoreMatch(title, artist, item.trackName ?? "", item.artistName ?? "");
    const previewBonus = item.previewUrl ? 5 : 0;
    if (s + previewBonus > bestScore) {
      bestScore = s + previewBonus;
      bestItem = item;
    }
  }

  if (!bestItem || bestScore < 25) return null;

  const coverUrl = bestItem.artworkUrl100
    ? bestItem.artworkUrl100.replace("100x100bb", "600x600bb")
    : undefined;

  return {
    album: bestItem.collectionName,
    coverUrl,
    previewUrl: bestItem.previewUrl || undefined,
    previewSource: bestItem.previewUrl ? "itunes" : undefined,
    durationMs: bestItem.trackTimeMillis,
  };
}

export async function enrichTrackPreview(
  title: string,
  artist: string
): Promise<Partial<PlaylistTrack>> {
  const deezer = await searchDeezer(title, artist);
  if (deezer?.previewUrl) {
    return deezer;
  }

  const itunes = await searchItunes(title, artist);
  if (itunes) {
    return {
      album: deezer?.album || itunes.album,
      coverUrl: deezer?.coverUrl || itunes.coverUrl,
      previewUrl: itunes.previewUrl || deezer?.previewUrl,
      previewSource: itunes.previewUrl ? "itunes" : deezer?.previewSource,
      durationMs: deezer?.durationMs || itunes.durationMs,
      deezerId: deezer?.deezerId,
    };
  }

  return deezer ?? {};
}

export async function enrichCandidates(
  candidates: RawCandidate[],
  prefix = "trk",
  preEnrichedMap?: Map<string, SimilarTrackCandidate>
): Promise<PlaylistTrack[]> {
  return mapWithConcurrency(candidates, 5, async (candidate, idx) => {
    const pre = preEnrichedMap?.get(trackSignature(candidate.title, candidate.artist));
    const media =
      pre?.previewUrl && pre?.coverUrl
        ? {
            album: pre.album,
            coverUrl: pre.coverUrl,
            previewUrl: pre.previewUrl,
            previewSource: "deezer" as const,
            durationMs: pre.durationMs,
            deezerId: pre.deezerId,
          }
        : await enrichTrackPreview(candidate.title, candidate.artist);

    return {
      id: `${prefix}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      title: candidate.title,
      artist: candidate.artist,
      matchReason: candidate.reason,
      matchScore: candidate.matchScore,
      ...media,
    };
  });
}
