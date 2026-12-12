import { normalizeKey } from "./recommendation-filter";
import type { SeedAudioProfile, TrackOrigin } from "./types";

export interface ScoredCandidateInput {
  title: string;
  artist: string;
  origin: TrackOrigin;
  source: "listenbrainz" | "playlist" | "deezer" | "gemini";
  deezerId?: string;
  coverUrl?: string;
  previewUrl?: string;
  album?: string;
  durationMs?: number;
  listenBrainzScore?: number;
  playlistHits?: number;
  isRelatedArtist?: boolean;
  bpm?: number;
  gain?: number;
  releaseYear?: number;
}

export interface RankedCandidate extends ScoredCandidateInput {
  totalScore: number;
  matchReason: string;
}

export function computeBpmScore(seedBpm?: number, candBpm?: number): number {
  if (!seedBpm || !candBpm || seedBpm <= 0 || candBpm <= 0) return 0;

  const diffNormal = Math.abs(seedBpm - candBpm);
  const diffHalf = Math.abs(seedBpm - candBpm * 2);
  const diffDouble = Math.abs(seedBpm - candBpm / 2);
  const minDiff = Math.min(diffNormal, diffHalf, diffDouble);

  if (minDiff <= 8) return 20;
  if (minDiff <= 16) return 15;
  if (minDiff <= 25) return 8;
  if (minDiff <= 35) return 3;
  if (minDiff > 45) return -8;
  return 0;
}

export function computeYearScore(
  seedYear?: number,
  candYear?: number,
  strongCoOccurrence = false
): number {
  if (!seedYear || !candYear) return 0;
  const diff = Math.abs(seedYear - candYear);
  if (diff <= 3) return 10;
  if (diff <= 6) return 7;
  if (diff <= 10) return 4;
  if (diff <= 15) return 0;
  return strongCoOccurrence ? 0 : -5;
}

export function computeGainScore(seedGain?: number, candGain?: number): number {
  if (typeof seedGain !== "number" || typeof candGain !== "number") return 0;
  const diff = Math.abs(seedGain - candGain);
  if (diff <= 1.5) return 10;
  if (diff <= 3.0) return 7;
  if (diff <= 5.0) return 4;
  if (diff > 7.0) return -4;
  return 0;
}

/**
 * Scores and ranks candidate tracks against the seed track using 5 real signals:
 * 1. Track-level co-occurrence (ListenBrainz sessions + human playlists) — up to 45 pts
 * 2. Tempo / BPM proximity (with half-time & double-time matching) — up to 20 pts
 * 3. Related artist / scene affinity — up to 15 pts
 * 4. Release era proximity — up to 10 pts
 * 5. Energy / loudness (`gain` dB) proximity — up to 10 pts
 */
export function scoreAndRankCandidates({
  seedProfile,
  candidates,
  relatedArtistKeys,
}: {
  seedProfile: SeedAudioProfile;
  candidates: ScoredCandidateInput[];
  relatedArtistKeys: Set<string>;
}): RankedCandidate[] {
  const scored: RankedCandidate[] = candidates.map((cand) => {
    const lbPoints =
      typeof cand.listenBrainzScore === "number"
        ? Math.min(30, Math.round(14 + cand.listenBrainzScore * 16))
        : 0;

    const hits = cand.playlistHits ?? 0;
    const playlistPoints =
      hits >= 4 ? 38 : hits >= 2 ? 28 : hits >= 1 ? 16 : 0;

    const coOccurrenceScore = Math.min(45, lbPoints + playlistPoints);
    const strongCoOccurrence = coOccurrenceScore >= 24;

    const bpmScore = computeBpmScore(seedProfile.bpm, cand.bpm);

    const primaryArtistKey = normalizeKey(
      cand.artist.split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0] ?? cand.artist
    );
    const isRelated =
      Boolean(cand.isRelatedArtist) || relatedArtistKeys.has(primaryArtistKey);
    const sceneScore = isRelated ? 15 : 0;

    const yearScore = computeYearScore(
      seedProfile.releaseYear,
      cand.releaseYear,
      strongCoOccurrence
    );
    const gainScore = computeGainScore(seedProfile.gain, cand.gain);

    const totalScore =
      coOccurrenceScore + bpmScore + sceneScore + yearScore + gainScore;

    let matchReason = "Vibe semelhante";
    if (hits >= 2) {
      matchReason = "Em playlists juntas";
    } else if (typeof cand.listenBrainzScore === "number") {
      matchReason = "Ouvintes em comum";
    } else if (bpmScore >= 15 && cand.bpm) {
      matchReason = `Ritmo parecido · ${Math.round(cand.bpm)} BPM`;
    } else if (isRelated) {
      matchReason = "Mesma cena musical";
    } else if (yearScore >= 7 && cand.releaseYear) {
      matchReason = `Mesma época · ${cand.releaseYear}`;
    }

    return {
      ...cand,
      isRelatedArtist: isRelated,
      totalScore,
      matchReason,
    };
  });

  return scored.sort((a, b) => b.totalScore - a.totalScore);
}
