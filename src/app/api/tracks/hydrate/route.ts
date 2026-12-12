import { NextResponse } from "next/server";
import { enrichTrackPreview, mapWithConcurrency } from "@/lib/audio-preview";
import { hydrateRequestSchema, type PlaylistTrack } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = hydrateRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Lista de faixas inválida." }, { status: 400 });
    }

    const hydrated: PlaylistTrack[] = await mapWithConcurrency(
      parsed.data.tracks,
      5,
      async (track) => {
        const media = await enrichTrackPreview(track.title, track.artist);
        return {
          ...track,
          ...media,
          deezerId: track.deezerId || media.deezerId,
        };
      }
    );

    return NextResponse.json({ tracks: hydrated });
  } catch {
    return NextResponse.json(
      { error: "Erro ao atualizar capas e prévias." },
      { status: 500 }
    );
  }
}
