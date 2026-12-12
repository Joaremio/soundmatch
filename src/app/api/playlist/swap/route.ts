import { NextResponse } from "next/server";
import { enrichCandidates } from "@/lib/audio-preview";
import { type SimilarTrackCandidate } from "@/lib/deezer-similar";
import { curateMultiSignalPlaylist } from "@/lib/fallback-curator";
import { generateSwapWithGroq, isGroqConfigured } from "@/lib/groq";
import { filterAndDedupeTracks } from "@/lib/recommendation-filter";
import { swapRequestSchema, type RawCandidate } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = swapRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Requisição de troca inválida." },
        { status: 400 }
      );
    }

    const { seed, exclude, count } = parsed.data;
    let raw: RawCandidate[] = [];
    let preEnrichedMap: Map<string, SimilarTrackCandidate> | undefined;

    if (isGroqConfigured()) {
      try {
        raw = await generateSwapWithGroq({ seed, exclude, count });
      } catch (groqErr) {
        console.warn(
          "[SoundMatch] Groq swap indisponível, usando fallback multi-sinal:",
          groqErr instanceof Error ? groqErr.message : groqErr
        );
      }
    }

    if (raw.length === 0) {
      const multi = await curateMultiSignalPlaylist({
        seedTitle: seed.title,
        seedArtist: seed.artist,
        knownOrigin: seed.origin,
        knownLanguage: seed.language,
        deep: true,
      });
      raw = multi.candidates;
      preEnrichedMap = multi.preEnrichedMap;
    }

    const filtered = filterAndDedupeTracks({
      seedTitle: seed.title,
      seedArtist: seed.artist,
      targetOrigin: seed.origin,
      candidates: raw,
      targetCount: count,
      maxPerArtist: 2,
      exclude,
    });

    const enriched = await enrichCandidates(
      filtered.tracks,
      "swp",
      preEnrichedMap
    );
    return NextResponse.json({ candidates: enriched });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Não foi possível buscar novas faixas.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
