import { enrichTrackPreview, mapWithConcurrency } from "./audio-preview";
import { getDeezerPlaylistCoOccurrences } from "./deezer-playlists";
import {
  getDeezerSeedAndSimilar,
  getDeezerTrackDetails,
  type SimilarTrackCandidate,
} from "./deezer-similar";
import type { HybridCurationResult } from "./gemini";
import { getListenBrainzSimilarRecordings } from "./listenbrainz";
import { classifyCandidateOrigin, detectSeedOrigin } from "./origin-detector";
import { trackSignature } from "./recommendation-filter";
import { scoreAndRankCandidates, type ScoredCandidateInput } from "./similarity-scorer";
import type { RawCandidate, SeedAudioProfile, TrackOrigin } from "./types";

export interface MultiSignalCurationResult extends HybridCurationResult {
  seedProfile: SeedAudioProfile;
  preEnrichedMap: Map<string, SimilarTrackCandidate>;
}

function buildPlaylistTitle(seedTitle: string): string {
  const base = `Vibe de ${seedTitle}`.trim();
  if (base.length <= 40) return `${base} ♡`;
  return `${base.slice(0, 38).trim()}… ♡`;
}

function formatTagLabel(tag: string): string {
  const clean = tag.trim();
  if (!clean) return "";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Track-level multi-signal curation engine (100% free, zero API keys):
 * combines ListenBrainz similar recordings + Deezer human playlist co-occurrence +
 * Deezer related artists/radio + BPM/Era/Gain audio scoring.
 */
export async function curateMultiSignalPlaylist({
  seedTitle,
  seedArtist,
  knownOrigin,
  knownLanguage,
  deep = false,
}: {
  seedTitle: string;
  seedArtist: string;
  knownOrigin?: TrackOrigin;
  knownLanguage?: string;
  deep?: boolean;
}): Promise<MultiSignalCurationResult> {
  // Fetch all 3 free track-level / artist-level sources in parallel
  const [deezerResult, listenBrainzResult, playlistCoOccurrences] = await Promise.all([
    getDeezerSeedAndSimilar(seedArtist, seedTitle, { limit: 50, deep }),
    getListenBrainzSimilarRecordings(seedArtist, seedTitle, 30),
    getDeezerPlaylistCoOccurrences(seedArtist, seedTitle, 40),
  ]);

  const {
    candidates: deezerCandidates,
    seedGenres,
    seedProfile,
    relatedArtistKeys,
  } = deezerResult;

  const detected =
    knownOrigin && knownLanguage
      ? { origin: knownOrigin, language: knownLanguage }
      : await detectSeedOrigin({
          title: seedTitle,
          artist: seedArtist,
          genres: seedGenres,
        });

  const mergedMap = new Map<string, ScoredCandidateInput>();
  const preEnrichedMap = new Map<string, SimilarTrackCandidate>();

  const upsertCandidate = (
    item: {
      title: string;
      artist: string;
      source: ScoredCandidateInput["source"];
      deezerId?: string;
      coverUrl?: string;
      previewUrl?: string;
      album?: string;
      durationMs?: number;
      listenBrainzScore?: number;
      playlistHits?: number;
    }
  ) => {
    const sig = trackSignature(item.title, item.artist);
    const origin = classifyCandidateOrigin({
      title: item.title,
      artist: item.artist,
      seedOrigin: detected.origin,
      genres: seedGenres,
    });

    const existing = mergedMap.get(sig);
    if (existing) {
      if (typeof item.listenBrainzScore === "number") {
        existing.listenBrainzScore = Math.max(
          existing.listenBrainzScore ?? 0,
          item.listenBrainzScore
        );
        existing.source = "listenbrainz";
      }
      if (typeof item.playlistHits === "number") {
        existing.playlistHits = (existing.playlistHits ?? 0) + item.playlistHits;
        if (!existing.listenBrainzScore) existing.source = "playlist";
      }
      existing.deezerId = existing.deezerId || item.deezerId;
      existing.coverUrl = existing.coverUrl || item.coverUrl;
      existing.previewUrl = existing.previewUrl || item.previewUrl;
      existing.album = existing.album || item.album;
      existing.durationMs = existing.durationMs || item.durationMs;
    } else {
      mergedMap.set(sig, {
        title: item.title,
        artist: item.artist,
        origin,
        source: item.source,
        deezerId: item.deezerId,
        coverUrl: item.coverUrl,
        previewUrl: item.previewUrl,
        album: item.album,
        durationMs: item.durationMs,
        listenBrainzScore: item.listenBrainzScore,
        playlistHits: item.playlistHits,
      });
    }

    if (item.deezerId || item.previewUrl || item.coverUrl) {
      const prev = preEnrichedMap.get(sig);
      preEnrichedMap.set(sig, {
        title: item.title,
        artist: item.artist,
        deezerId: prev?.deezerId || item.deezerId,
        coverUrl: prev?.coverUrl || item.coverUrl,
        previewUrl: prev?.previewUrl || item.previewUrl,
        album: prev?.album || item.album,
        durationMs: prev?.durationMs || item.durationMs,
      });
    }
  };

  for (const lb of listenBrainzResult.candidates) {
    upsertCandidate({
      title: lb.title,
      artist: lb.artist,
      source: "listenbrainz",
      listenBrainzScore: lb.lbScore,
    });
  }

  for (const pl of playlistCoOccurrences) {
    upsertCandidate({
      title: pl.title,
      artist: pl.artist,
      source: "playlist",
      playlistHits: pl.playlistHits,
      deezerId: pl.deezerId,
      coverUrl: pl.coverUrl,
      previewUrl: pl.previewUrl,
      album: pl.album,
      durationMs: pl.durationMs,
    });
  }

  for (const dz of deezerCandidates) {
    upsertCandidate({
      title: dz.title,
      artist: dz.artist,
      source: "deezer",
      deezerId: dz.deezerId,
      coverUrl: dz.coverUrl,
      previewUrl: dz.previewUrl,
      album: dz.album,
      durationMs: dz.durationMs,
    });
  }

  const allMerged = Array.from(mergedMap.values()).filter(
    (c) => c.origin === detected.origin
  );

  // Resolve deezerId for top ListenBrainz-only candidates so we can inspect BPM/year/gain
  const missingDeezer = allMerged.filter((c) => !c.deezerId).slice(0, 15);
  await mapWithConcurrency(missingDeezer, 5, async (cand) => {
    const media = await enrichTrackPreview(cand.title, cand.artist);
    if (media.deezerId) cand.deezerId = media.deezerId;
    if (media.coverUrl) cand.coverUrl = media.coverUrl;
    if (media.previewUrl) cand.previewUrl = media.previewUrl;
    if (media.album) cand.album = media.album;
    if (media.durationMs) cand.durationMs = media.durationMs;

    if (media.previewUrl || media.coverUrl) {
      preEnrichedMap.set(trackSignature(cand.title, cand.artist), {
        title: cand.title,
        artist: cand.artist,
        deezerId: cand.deezerId,
        coverUrl: cand.coverUrl,
        previewUrl: cand.previewUrl,
        album: cand.album,
        durationMs: cand.durationMs,
      });
    }
  });

  // Fetch BPM, gain, and releaseYear for top candidates with deezerId
  const candidatesForAudioCheck = allMerged.filter((c) => c.deezerId).slice(0, 36);
  await mapWithConcurrency(candidatesForAudioCheck, 8, async (cand) => {
    if (!cand.deezerId) return;
    const details = await getDeezerTrackDetails(cand.deezerId);
    if (!details) return;
    cand.bpm = details.bpm;
    cand.gain = details.gain;
    cand.releaseYear = details.releaseYear;
  });

  const ranked = scoreAndRankCandidates({
    seedProfile,
    candidates: allMerged,
    relatedArtistKeys,
  });

  const rawCandidates: RawCandidate[] = ranked.map((r) => ({
    title: r.title,
    artist: r.artist,
    origin: r.origin,
    reason: r.matchReason,
    matchScore: r.totalScore,
    source: r.source,
  }));

  const mergedTags = [
    ...seedGenres,
    ...listenBrainzResult.tags.map(formatTagLabel),
  ]
    .filter(Boolean)
    .filter((tag, idx, arr) => arr.indexOf(tag) === idx)
    .slice(0, 4);

  const defaultTags =
    detected.origin === "BR"
      ? ["Brasil", "Mesma vibe"]
      : ["Internacional", "Mesma vibe"];

  return {
    origin: detected.origin,
    language: detected.language,
    vibeTags: mergedTags.length > 0 ? mergedTags : defaultTags,
    playlistTitle: buildPlaylistTitle(seedTitle),
    subtitle: `Selecionadas pelo som e playlists de ${seedArtist}`,
    candidates: rawCandidates,
    seedProfile,
    preEnrichedMap,
  };
}

export async function curateWithoutAi(params: {
  seedTitle: string;
  seedArtist: string;
  seedGenres?: string[];
  similarCandidates?: SimilarTrackCandidate[];
}): Promise<MultiSignalCurationResult> {
  return curateMultiSignalPlaylist({
    seedTitle: params.seedTitle,
    seedArtist: params.seedArtist,
  });
}
