import { NextResponse } from "next/server";
import { getValidYouTubeAccessToken } from "@/lib/oauth-session";
import { resolveYouTubeVideoIds } from "@/lib/platform-resolver";
import { exportYoutubeSchema } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = exportYoutubeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dados da playlist inválidos." }, { status: 400 });
    }

    const { title, description, mode, privacy, tracks } = parsed.data;

    let accessToken: string | undefined;
    if (mode === "oauth") {
      const token = await getValidYouTubeAccessToken();
      if (!token) {
        return NextResponse.json(
          { error: "Conecte sua conta do Google/YouTube antes de salvar.", needsAuth: true },
          { status: 401 }
        );
      }
      accessToken = token;
    }

    const resolved = await resolveYouTubeVideoIds(tracks, accessToken);
    const videoIds: string[] = [];
    const missingTracks: string[] = [];

    for (const item of resolved) {
      if (item.videoId) {
        videoIds.push(item.videoId);
      } else {
        missingTracks.push(`${item.track.artist} - ${item.track.title}`);
      }
    }

    if (videoIds.length === 0) {
      return NextResponse.json(
        {
          error:
            "Não encontramos os vídeos dessas faixas no YouTube. Verifique se YOUTUBE_API_KEY está configurada para fallback de busca.",
        },
        { status: 422 }
      );
    }

    if (mode === "quick-queue") {
      return NextResponse.json({
        queueUrl: `https://www.youtube.com/watch_videos?video_ids=${videoIds.join(",")}`,
        matchedCount: videoIds.length,
        missingTracks,
      });
    }

    // OAuth mode: create official playlist on user's YouTube / YouTube Music account
    const createRes = await fetch(
      "https://www.googleapis.com/youtube/v3/playlists?part=snippet,status",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          snippet: {
            title,
            description: description || "Playlist criada com SoundMatch ♡",
          },
          status: {
            privacyStatus: privacy,
          },
        }),
        cache: "no-store",
      }
    );

    if (!createRes.ok) {
      const errText = await createRes.text();
      return NextResponse.json(
        {
          error:
            createRes.status === 401
              ? "Sessão do YouTube expirada. Reconecte sua conta Google."
              : `Falha ao criar playlist no YouTube (${createRes.status}): ${errText}`,
          needsAuth: createRes.status === 401,
        },
        { status: createRes.status }
      );
    }

    const created = (await createRes.json()) as { id: string };
    let addedCount = 0;

    // YouTube Data API requires inserting playlistItems sequentially to preserve order cleanly
    for (const videoId of videoIds) {
      const itemRes = await fetch(
        "https://www.googleapis.com/youtube/v3/playlistItems?part=snippet",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            snippet: {
              playlistId: created.id,
              resourceId: {
                kind: "youtube#video",
                videoId,
              },
            },
          }),
          cache: "no-store",
        }
      );
      if (itemRes.ok) {
        addedCount++;
      }
    }

    return NextResponse.json({
      youtubeUrl: `https://www.youtube.com/playlist?list=${created.id}`,
      youtubeMusicUrl: `https://music.youtube.com/playlist?list=${created.id}`,
      addedCount,
      missingTracks,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao exportar para o YouTube.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
