import { NextResponse } from "next/server";
import { enrichCandidates } from "@/lib/audio-preview";
import { curateMultiSignalPlaylist } from "@/lib/fallback-curator";
import { isGroqConfigured, refinePlaylistWithGroq } from "@/lib/groq";
import { InvalidMusicLinkError } from "@/lib/link-parser";
import { filterAndDedupeTracks } from "@/lib/recommendation-filter";
import { resolveSeedFromInput } from "@/lib/seed-resolver";
import {
  generateRequestSchema,
  type GeneratedPlaylist,
  type RawCandidate,
} from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = generateRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados inválidos." },
        { status: 400 }
      );
    }

    const { url, count } = parsed.data;
    const seedMeta = await resolveSeedFromInput(url);

    // Free track-level multi-signal engine (ListenBrainz + Playlists + Deezer Audio Profile)
    const multiSignal = await curateMultiSignalPlaylist({
      seedTitle: seedMeta.title,
      seedArtist: seedMeta.artist,
    });

    let finalOrigin = multiSignal.origin;
    let finalLanguage = multiSignal.language;
    let finalVibeTags = multiSignal.vibeTags;
    let finalTitle = multiSignal.playlistTitle;
    let finalSubtitle = multiSignal.subtitle;
    let finalCandidates: RawCandidate[] = multiSignal.candidates;

    // Free Groq refinement (no credit card; graceful fallback to multi-signal ranking on 429/error)
    if (isGroqConfigured()) {
      try {
        const refined = await refinePlaylistWithGroq({
          seedTitle: seedMeta.title,
          seedArtist: seedMeta.artist,
          seedOrigin: multiSignal.origin,
          seedLanguage: multiSignal.language,
          seedProfile: multiSignal.seedProfile,
          candidates: multiSignal.candidates.slice(0, 35).map((c) => ({
            title: c.title,
            artist: c.artist,
          })),
          targetCount: count,
        });

        if (refined.candidates.length >= count) {
          finalOrigin = refined.origin;
          finalLanguage = refined.language;
          finalVibeTags =
            refined.vibeTags.length > 0 ? refined.vibeTags : multiSignal.vibeTags;
          finalTitle = refined.playlistTitle;
          finalSubtitle = refined.subtitle;
          finalCandidates = refined.candidates;
        }
      } catch (groqErr) {
        console.warn(
          "[SoundMatch] Groq indisponível, usando ranking multi-sinal gratuito:",
          groqErr instanceof Error ? groqErr.message : groqErr
        );
      }
    }

    const filtered = filterAndDedupeTracks({
      seedTitle: seedMeta.title,
      seedArtist: seedMeta.artist,
      targetOrigin: finalOrigin,
      candidates: finalCandidates,
      targetCount: count,
      maxPerArtist: 2,
    });

    if (filtered.tracks.length === 0) {
      return NextResponse.json(
        {
          error:
            "Não encontramos faixas semelhantes suficientes para essa música no catálogo gratuito. Tente outro link da mesma música!",
        },
        { status: 422 }
      );
    }

    const [enrichedTracks, enrichedReserve] = await Promise.all([
      enrichCandidates(filtered.tracks, "trk", multiSignal.preEnrichedMap),
      enrichCandidates(
        filtered.reservePool.slice(0, 6),
        "res",
        multiSignal.preEnrichedMap
      ),
    ]);

    const playlist: GeneratedPlaylist = {
      title: finalTitle,
      subtitle: finalSubtitle,
      seed: {
        ...seedMeta,
        origin: finalOrigin,
        language: finalLanguage,
        vibeTags: finalVibeTags,
        audioProfile: multiSignal.seedProfile,
      },
      tracks: enrichedTracks,
      reservePool: enrichedReserve,
    };

    return NextResponse.json({ playlist });
  } catch (err) {
    if (err instanceof InvalidMusicLinkError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message =
      err instanceof Error ? err.message : "Erro inesperado ao gerar a playlist.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
