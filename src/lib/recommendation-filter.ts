import type { RawCandidate, TrackOrigin } from "./types";

export function normalizeKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\[(][^\])]*[\])]/g, " ")
    .replace(/\b(?:feat|ft|featuring|part)\.?\b.*$/i, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function trackSignature(title: string, artist: string): string {
  return `${normalizeKey(artist)}::${normalizeKey(title)}`;
}

export interface FilterTracksInput {
  seedTitle: string;
  seedArtist: string;
  targetOrigin: TrackOrigin;
  candidates: RawCandidate[];
  targetCount: number;
  maxPerArtist?: number;
  exclude?: Array<{ title: string; artist: string }>;
}

export interface FilterTracksResult {
  tracks: RawCandidate[];
  reservePool: RawCandidate[];
}

/**
 * Enforces strict origin affinity (BR -> BR, INTL -> INTL), removes seed/excluded/duplicates,
 * caps tracks per artist for variety, and splits into primary tracks + instant swap reservePool.
 */
export function filterAndDedupeTracks({
  seedTitle,
  seedArtist,
  targetOrigin,
  candidates,
  targetCount,
  maxPerArtist = 2,
  exclude = [],
}: FilterTracksInput): FilterTracksResult {
  const seenSignatures = new Set<string>();
  const artistCounts = new Map<string, number>();

  seenSignatures.add(trackSignature(seedTitle, seedArtist));
  for (const item of exclude) {
    seenSignatures.add(trackSignature(item.title, item.artist));
  }

  const accepted: RawCandidate[] = [];

  for (const candidate of candidates) {
    if (candidate.origin !== targetOrigin) continue;

    const cleanTitle = candidate.title.trim();
    const cleanArtist = candidate.artist.trim();
    if (!cleanTitle || !cleanArtist) continue;

    const sig = trackSignature(cleanTitle, cleanArtist);
    if (seenSignatures.has(sig)) continue;

    const primaryArtist = normalizeKey(cleanArtist.split(/,|&|\band\b|\be\b/i)[0] ?? cleanArtist);
    const currentArtistCount = artistCounts.get(primaryArtist) ?? 0;
    if (currentArtistCount >= maxPerArtist) continue;

    seenSignatures.add(sig);
    artistCounts.set(primaryArtist, currentArtistCount + 1);
    accepted.push({
      ...candidate,
      title: cleanTitle,
      artist: cleanArtist,
    });
  }

  return {
    tracks: accepted.slice(0, targetCount),
    reservePool: accepted.slice(targetCount),
  };
}
