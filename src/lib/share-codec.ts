import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from "lz-string";
import { sharePayloadSchema, type GeneratedPlaylist, type PlaylistTrack, type SeedTrack, type SharePayloadV1 } from "./types";

export function encodeSharePayload(playlist: {
  title: string;
  subtitle?: string;
  seed: SeedTrack;
  tracks: PlaylistTrack[];
}): string {
  const payload: SharePayloadV1 = {
    v: 1,
    n: playlist.title.slice(0, 120),
    sub: playlist.subtitle?.slice(0, 200),
    s: {
      t: playlist.seed.title,
      a: playlist.seed.artist,
      p: playlist.seed.source,
      u: playlist.seed.sourceUrl,
      o: playlist.seed.origin,
      l: playlist.seed.language,
      c: playlist.seed.coverUrl,
      g: playlist.seed.vibeTags.slice(0, 5),
    },
    t: playlist.tracks.slice(0, 30).map((track) => ({
      t: track.title,
      a: track.artist,
      ...(track.deezerId ? { d: track.deezerId } : {}),
      ...(track.spotifyId ? { s: track.spotifyId } : {}),
      ...(track.youtubeId ? { y: track.youtubeId } : {}),
    })),
  };

  return compressToEncodedURIComponent(JSON.stringify(payload));
}

export function decodeSharePayload(encoded: string): Omit<GeneratedPlaylist, "reservePool"> | null {
  try {
    const clean = encoded.replace(/^#?p=/, "").trim();
    if (!clean) return null;

    const jsonText = decompressFromEncodedURIComponent(clean);
    if (!jsonText) return null;

    const parsedJson = JSON.parse(jsonText);
    const parsed = sharePayloadSchema.safeParse(parsedJson);
    if (!parsed.success) return null;

    const data = parsed.data;
    const seed: SeedTrack = {
      title: data.s.t,
      artist: data.s.a,
      source: data.s.p,
      sourceUrl: data.s.u,
      origin: data.s.o,
      language: data.s.l,
      coverUrl: data.s.c,
      vibeTags: data.s.g ?? [],
    };

    const tracks: PlaylistTrack[] = data.t.map((item, idx) => ({
      id: `shared-${idx}-${item.d ?? item.s ?? idx}`,
      title: item.t,
      artist: item.a,
      deezerId: item.d,
      spotifyId: item.s,
      youtubeId: item.y,
    }));

    return {
      title: data.n,
      subtitle: data.sub ?? `Baseada em ${seed.title}`,
      seed,
      tracks,
    };
  } catch {
    return null;
  }
}
