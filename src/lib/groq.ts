import { z } from "zod";
import type { RawCandidate, SeedAudioProfile, SeedTrack, TrackOrigin } from "./types";

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile";

export const groqTrackItemSchema = z.object({
  title: z.string().trim().min(1).max(200),
  artist: z.string().trim().min(1).max(200),
  origin: z.enum(["BR", "INTL"]),
  reason: z.string().trim().max(80).optional(),
});

export const groqRefineResponseSchema = z.object({
  origin: z.enum(["BR", "INTL"]),
  language: z.string().trim().min(1).max(40),
  vibeTags: z.array(z.string().trim().min(1).max(40)).max(6).default([]),
  playlistTitle: z.string().trim().min(1).max(80),
  subtitle: z.string().trim().min(1).max(160),
  tracks: z.array(groqTrackItemSchema).min(1),
});

export const groqSwapResponseSchema = z.object({
  tracks: z.array(groqTrackItemSchema).min(1),
});

export type GroqRefineResult = z.infer<typeof groqRefineResponseSchema>;

export function isGroqConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

function getGroqModel(): string {
  return process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
}

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export function parseGroqRefineJson(raw: string): GroqRefineResult {
  const parsed = JSON.parse(stripJsonFence(raw));
  return groqRefineResponseSchema.parse(parsed);
}

export function parseGroqSwapJson(raw: string): RawCandidate[] {
  const parsed = JSON.parse(stripJsonFence(raw));
  const validated = groqSwapResponseSchema.parse(parsed);
  return validated.tracks.map((t) => ({
    title: t.title,
    artist: t.artist,
    origin: t.origin,
    reason: t.reason,
    source: "groq" as const,
  }));
}

async function callGroqChatJson(
  systemPrompt: string,
  userPrompt: string,
  temperature = 0.55
): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GROQ_API_KEY não configurada.");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  try {
    const res = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: getGroqModel(),
        temperature,
        max_tokens: 1800,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Groq API ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("Groq retornou resposta vazia.");
    }
    return content;
  } finally {
    clearTimeout(timer);
  }
}

export interface GroqRefinedPlaylist {
  origin: TrackOrigin;
  language: string;
  vibeTags: string[];
  playlistTitle: string;
  subtitle: string;
  candidates: RawCandidate[];
}

/**
 * Uses Groq (free tier `llama-3.3-70b-versatile`) to discard off-vibe tracks,
 * reorder the strongest matches, and fill missing slots while strictly enforcing BR/INTL affinity.
 */
export async function refinePlaylistWithGroq({
  seedTitle,
  seedArtist,
  seedOrigin,
  seedLanguage,
  seedProfile,
  candidates,
  targetCount,
}: {
  seedTitle: string;
  seedArtist: string;
  seedOrigin: TrackOrigin;
  seedLanguage: string;
  seedProfile?: SeedAudioProfile;
  candidates: Array<{ title: string; artist: string }>;
  targetCount: number;
}): Promise<GroqRefinedPlaylist> {
  const desiredTotal = targetCount + 6;
  const candidateLines = candidates
    .slice(0, 35)
    .map((c, idx) => `${idx + 1}. ${c.artist} - ${c.title}`)
    .join("\n");

  const profileBits = [
    seedProfile?.bpm ? `BPM ~${Math.round(seedProfile.bpm)}` : null,
    seedProfile?.releaseYear ? `Ano ${seedProfile.releaseYear}` : null,
    seedProfile?.genres?.length ? `Gêneros: ${seedProfile.genres.join(", ")}` : null,
  ]
    .filter(Boolean)
    .join(" | ");

  const originRule =
    seedOrigin === "BR"
      ? 'A música base é BRASILEIRA ("BR"). TODAS as faixas DEVEM ser brasileiras ("BR"). Não inclua nenhuma música gringa!'
      : `A música base é INTERNACIONAL ("INTL", idioma ${seedLanguage}). TODAS as faixas DEVEM ser internacionais ("INTL") na mesma língua/cena. Não inclua nenhuma música brasileira!`;

  const systemPrompt =
    "Você é um curador musical especialista em similaridade sonora e criação de playlists. Responda SEMPRE com JSON válido seguindo exatamente o esquema pedido.";

  const userPrompt = `Música base: "${seedTitle}" — ${seedArtist}
Perfil: ${profileBits || "Pop/Atual"}
Origem obrigatória: ${seedOrigin} (${originRule})

Candidatos reais coletados (remova os que destoarem da vibe/ritmo/época):
${candidateLines || "(lista vazia)"}

Retorne um JSON exatamente neste formato:
{
  "origin": "${seedOrigin}",
  "language": "${seedLanguage}",
  "vibeTags": ["tag1", "tag2", "tag3"],
  "playlistTitle": "Título curto e estiloso em PT-BR (máx 40 chars)",
  "subtitle": "Subtítulo curto em PT-BR (máx 75 chars)",
  "tracks": [
    { "title": "Nome da música", "artist": "Artista", "origin": "${seedOrigin}", "reason": "Motivo curto em PT-BR (máx 35 chars)" }
  ]
}

Regras:
- Retorne ${desiredTotal} músicas reais e únicas (sem repetir "${seedTitle}" de "${seedArtist}", máx 2 por artista).
- Priorize os melhores candidatos da lista que combinam com a produção, energia e época da música base, e complete com recomendações reais da mesma cena se precisar.
- Mantenha "reason" curto e natural em português (ex: "Synth-pop vibrante", "Mesma energia e época").`;

  const rawContent = await callGroqChatJson(systemPrompt, userPrompt, 0.55);
  const parsed = parseGroqRefineJson(rawContent);

  return {
    origin: parsed.origin,
    language: parsed.language,
    vibeTags: parsed.vibeTags.slice(0, 4),
    playlistTitle: parsed.playlistTitle,
    subtitle: parsed.subtitle,
    candidates: parsed.tracks.map((t) => ({
      title: t.title,
      artist: t.artist,
      origin: t.origin,
      reason: t.reason,
      source: "groq" as const,
    })),
  };
}

/**
 * Generates fresh swap candidates via Groq strictly matching seed origin and excluding seen tracks.
 */
export async function generateSwapWithGroq({
  seed,
  exclude,
  count = 6,
}: {
  seed: SeedTrack;
  exclude: Array<{ title: string; artist: string }>;
  count?: number;
}): Promise<RawCandidate[]> {
  const excludeList = exclude
    .slice(0, 50)
    .map((t) => `- ${t.artist} - ${t.title}`)
    .join("\n");

  const profileBits = [
    seed.audioProfile?.bpm ? `BPM ~${Math.round(seed.audioProfile.bpm)}` : null,
    seed.audioProfile?.releaseYear ? `Ano ${seed.audioProfile.releaseYear}` : null,
    seed.audioProfile?.genres?.length
      ? `Gêneros: ${seed.audioProfile.genres.join(", ")}`
      : null,
  ]
    .filter(Boolean)
    .join(" | ");

  const originRule =
    seed.origin === "BR"
      ? 'TODAS as faixas DEVEM ser brasileiras ("BR").'
      : `TODAS as faixas DEVEM ser internacionais ("INTL", idioma ${seed.language}).`;

  const systemPrompt =
    "Você é um curador musical. Responda SEMPRE com JSON válido seguindo o esquema pedido.";

  const userPrompt = `Sugira ${count + 2} músicas reais parecidas com "${seed.title}" — ${seed.artist} (${profileBits || seed.vibeTags.join(", ") || "mesma vibe"}).
Regra de origem: ${originRule}
NÃO repita a música base nem nenhuma destas:
${excludeList || "(nenhuma)"}

JSON esperado:
{
  "tracks": [
    { "title": "Música", "artist": "Artista", "origin": "${seed.origin}", "reason": "Motivo curto em PT-BR (máx 35 chars)" }
  ]
}`;

  const rawContent = await callGroqChatJson(systemPrompt, userPrompt, 0.7);
  return parseGroqSwapJson(rawContent);
}
