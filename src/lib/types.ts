import { z } from "zod";

export type TrackOrigin = "BR" | "INTL";
export type PlaylistSize = 10 | 15 | 20;
export type MusicPlatform = "spotify" | "youtube";

export interface SeedAudioProfile {
  bpm?: number;
  gain?: number;
  releaseYear?: number;
  genres: string[];
}

export interface SeedTrack {
  title: string;
  artist: string;
  source: MusicPlatform;
  sourceUrl: string;
  coverUrl?: string;
  origin: TrackOrigin;
  language: string;
  vibeTags: string[];
  audioProfile?: SeedAudioProfile;
  spotifyId?: string;
  youtubeId?: string;
}

export interface PlaylistTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  previewUrl?: string;
  previewSource?: "deezer" | "itunes";
  durationMs?: number;
  matchReason?: string;
  matchScore?: number;
  spotifyId?: string;
  youtubeId?: string;
  deezerId?: string;
}

export interface GeneratedPlaylist {
  title: string;
  subtitle: string;
  seed: SeedTrack;
  tracks: PlaylistTrack[];
  reservePool: PlaylistTrack[];
}

export interface RawCandidate {
  title: string;
  artist: string;
  origin: TrackOrigin;
  reason?: string;
  matchScore?: number;
  source: "listenbrainz" | "playlist" | "deezer" | "groq" | "gemini";
}

export const seedAudioProfileSchema = z.object({
  bpm: z.number().positive().optional(),
  gain: z.number().optional(),
  releaseYear: z.number().int().optional(),
  genres: z.array(z.string().max(60)).max(10),
});

export const seedTrackSchema = z.object({
  title: z.string().min(1).max(200),
  artist: z.string().min(1).max(200),
  source: z.enum(["spotify", "youtube"]),
  sourceUrl: z.string().url(),
  coverUrl: z.string().url().optional(),
  origin: z.enum(["BR", "INTL"]),
  language: z.string().min(1).max(40),
  vibeTags: z.array(z.string().max(40)).max(8),
  audioProfile: seedAudioProfileSchema.optional(),
  spotifyId: z.string().optional(),
  youtubeId: z.string().optional(),
});

export const playlistTrackSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(200),
  artist: z.string().min(1).max(200),
  album: z.string().max(200).optional(),
  coverUrl: z.string().url().optional(),
  previewUrl: z.string().url().optional(),
  previewSource: z.enum(["deezer", "itunes"]).optional(),
  durationMs: z.number().int().positive().optional(),
  matchReason: z.string().max(80).optional(),
  matchScore: z.number().optional(),
  spotifyId: z.string().optional(),
  youtubeId: z.string().optional(),
  deezerId: z.string().optional(),
});

export const generateRequestSchema = z.object({
  url: z.string().trim().min(1, "Cole o link de uma música para começar."),
  count: z.union([z.literal(10), z.literal(15), z.literal(20)]).default(15),
});

export const swapRequestSchema = z.object({
  seed: seedTrackSchema,
  exclude: z
    .array(
      z.object({
        title: z.string().min(1),
        artist: z.string().min(1),
      })
    )
    .max(100),
  count: z.number().int().min(1).max(10).default(6),
});

export const hydrateRequestSchema = z.object({
  tracks: z
    .array(
      z.object({
        id: z.string().min(1),
        title: z.string().min(1),
        artist: z.string().min(1),
        deezerId: z.string().optional(),
        spotifyId: z.string().optional(),
        youtubeId: z.string().optional(),
      })
    )
    .min(1)
    .max(30),
});

export const exportSpotifySchema = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(300).optional(),
  isPublic: z.boolean().default(false),
  tracks: z.array(playlistTrackSchema).min(1).max(30),
});

export const exportYoutubeSchema = z.object({
  title: z.string().trim().min(1).max(150),
  description: z.string().trim().max(500).optional(),
  mode: z.enum(["oauth", "quick-queue"]),
  privacy: z.enum(["unlisted", "private", "public"]).default("unlisted"),
  tracks: z.array(playlistTrackSchema).min(1).max(30),
});

export const sharePayloadSchema = z.object({
  v: z.literal(1),
  n: z.string().min(1).max(120),
  sub: z.string().max(200).optional(),
  s: z.object({
    t: z.string().min(1),
    a: z.string().min(1),
    p: z.enum(["spotify", "youtube"]),
    u: z.string().url(),
    o: z.enum(["BR", "INTL"]),
    l: z.string().min(1),
    c: z.string().optional(),
    g: z.array(z.string()).max(6).optional(),
  }),
  t: z
    .array(
      z.object({
        t: z.string().min(1),
        a: z.string().min(1),
        d: z.string().optional(),
        s: z.string().optional(),
        y: z.string().optional(),
      })
    )
    .min(1)
    .max(30),
});

export type SharePayloadV1 = z.infer<typeof sharePayloadSchema>;
