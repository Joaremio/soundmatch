import { normalizeKey, trackSignature } from "./recommendation-filter";

export interface ListenBrainzCandidate {
  title: string;
  artist: string;
  lbScore: number;
}

export interface ListenBrainzResult {
  candidates: ListenBrainzCandidate[];
  tags: string[];
}

const LB_ALGORITHM =
  "session_based_days_7500_session_300_contribution_5_threshold_15_limit_50_skip_30_top_n_listeners_1000";

const mbidCache = new Map<string, { mbid: string | null; tags: string[] }>();
const similarCache = new Map<string, ListenBrainzResult>();

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 4500,
  headers?: Record<string, string>
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers,
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function lookupMusicBrainzRecording(
  artist: string,
  title: string
): Promise<{ mbid: string | null; tags: string[] }> {
  const primaryArtist =
    artist.split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0]?.trim() || artist.trim();
  const cleanTitle = title.replace(/\s*[\[(][^\])]*[\])]/g, "").trim() || title;
  const key = trackSignature(cleanTitle, primaryArtist);

  if (mbidCache.has(key)) {
    return mbidCache.get(key)!;
  }

  const query = `recording:"${cleanTitle}" AND artist:"${primaryArtist}"`;
  const url = `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(
    query
  )}&fmt=json&limit=5`;

  const data = await fetchJsonWithTimeout<{
    recordings?: Array<{
      id?: string;
      title?: string;
      score?: number;
      "artist-credit"?: Array<{ name?: string }>;
      tags?: Array<{ name?: string; count?: number }>;
    }>;
  }>(url, 3800, {
    "User-Agent": "SoundMatch/1.0 (https://soundmatch.app)",
    Accept: "application/json",
  });

  const recordings = data?.recordings ?? [];
  const normArtist = normalizeKey(primaryArtist);
  const normTitle = normalizeKey(cleanTitle);

  let bestMbid: string | null = null;
  let bestTags: string[] = [];

  for (const rec of recordings) {
    if (!rec.id || (rec.score ?? 0) < 75) continue;
    const recArtist = normalizeKey(
      rec["artist-credit"]?.map((a) => a.name).join(" ") ?? ""
    );
    const recTitle = normalizeKey(rec.title ?? "");
    if (
      (recTitle === normTitle || recTitle.includes(normTitle)) &&
      (recArtist.includes(normArtist) || normArtist.includes(recArtist))
    ) {
      bestMbid = rec.id;
      bestTags = (rec.tags ?? [])
        .filter((t) => t.name && (t.count ?? 0) >= 1)
        .slice(0, 5)
        .map((t) => t.name!);
      break;
    }
  }

  if (!bestMbid && recordings[0]?.id && (recordings[0].score ?? 0) >= 85) {
    bestMbid = recordings[0].id;
    bestTags = (recordings[0].tags ?? [])
      .filter((t) => t.name)
      .slice(0, 5)
      .map((t) => t.name!);
  }

  const result = { mbid: bestMbid, tags: bestTags };
  mbidCache.set(key, result);
  return result;
}

/**
 * Fetches track-to-track collaborative filtering recommendations from ListenBrainz
 * ("listeners who played this exact track also played..."). Free & zero-key.
 */
export async function getListenBrainzSimilarRecordings(
  artist: string,
  title: string,
  limit = 30
): Promise<ListenBrainzResult> {
  const key = trackSignature(title, artist);
  if (similarCache.has(key)) {
    return similarCache.get(key)!;
  }

  const { mbid, tags } = await lookupMusicBrainzRecording(artist, title);
  if (!mbid) {
    return { candidates: [], tags };
  }

  const url = `https://labs.api.listenbrainz.org/similar-recordings/json?recording_mbids=${encodeURIComponent(
    mbid
  )}&algorithm=${LB_ALGORITHM}`;

  const raw = await fetchJsonWithTimeout<
    Array<{
      recording_name?: string;
      artist_credit_name?: string;
      score?: number;
    }>
  >(url, 4800);

  if (!Array.isArray(raw)) {
    return { candidates: [], tags };
  }

  const seen = new Set<string>();
  const candidates: ListenBrainzCandidate[] = [];

  for (const item of raw) {
    const recTitle = item.recording_name?.trim();
    const recArtist = item.artist_credit_name?.trim();
    if (!recTitle || !recArtist) continue;

    const sig = trackSignature(recTitle, recArtist);
    if (seen.has(sig)) continue;
    seen.add(sig);

    candidates.push({
      title: recTitle,
      artist: recArtist,
      lbScore: typeof item.score === "number" ? item.score : 0.5,
    });
    if (candidates.length >= limit) break;
  }

  const result = { candidates, tags };
  similarCache.set(key, result);
  return result;
}
