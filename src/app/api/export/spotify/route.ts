import { NextResponse } from "next/server";
import { mapWithConcurrency } from "@/lib/audio-preview";
import { getValidSpotifyAccessToken } from "@/lib/oauth-session";
import { resolveSpotifyTrackUri } from "@/lib/platform-resolver";
import { exportSpotifySchema } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const accessToken = await getValidSpotifyAccessToken();
    if (!accessToken) {
      return NextResponse.json(
        { error: "Conecte sua conta do Spotify antes de exportar.", needsAuth: true },
        { status: 401 }
      );
    }

    const body = await req.json();
    const parsed = exportSpotifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dados da playlist inválidos." }, { status: 400 });
    }

    const { title, description, isPublic, tracks } = parsed.data;

    // Resolve Spotify track URIs concurrently
    const resolved = await mapWithConcurrency(tracks, 4, async (track) => {
      const uri = track.spotifyId
        ? `spotify:track:${track.spotifyId}`
        : await resolveSpotifyTrackUri(track.title, track.artist, accessToken);
      return { track, uri };
    });

    const uris: string[] = [];
    const missingTracks: string[] = [];

    for (const item of resolved) {
      if (item.uri) {
        uris.push(item.uri);
      } else {
        missingTracks.push(`${item.track.artist} - ${item.track.title}`);
      }
    }

    if (uris.length === 0) {
      return NextResponse.json(
        { error: "Nenhuma faixa foi encontrada no catálogo do Spotify." },
        { status: 422 }
      );
    }

    // Spotify 2026 Personal Tier standard endpoint: POST /v1/me/playlists
    const createRes = await fetch("https://api.spotify.com/v1/me/playlists", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: title,
        description: description || "Playlist criada com SoundMatch ♡",
        public: isPublic,
      }),
      cache: "no-store",
    });

    if (!createRes.ok) {
      const errText = await createRes.text();
      return NextResponse.json(
        {
          error:
            createRes.status === 401 || createRes.status === 403
              ? "Permissão do Spotify expirada ou conta não autorizada na allowlist do app."
              : `Falha ao criar playlist no Spotify (${createRes.status}): ${errText}`,
          needsAuth: createRes.status === 401,
        },
        { status: createRes.status }
      );
    }

    const createdPlaylist = (await createRes.json()) as {
      id: string;
      external_urls?: { spotify?: string };
    };

    const addRes = await fetch(
      `https://api.spotify.com/v1/playlists/${createdPlaylist.id}/tracks`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ uris }),
        cache: "no-store",
      }
    );

    if (!addRes.ok) {
      return NextResponse.json(
        { error: "A playlist foi criada, mas houve erro ao adicionar as faixas no Spotify." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      playlistUrl:
        createdPlaylist.external_urls?.spotify ||
        `https://open.spotify.com/playlist/${createdPlaylist.id}`,
      addedCount: uris.length,
      missingTracks,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao exportar para o Spotify.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
