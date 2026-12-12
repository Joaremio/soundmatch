import { GoogleGenAI, Type } from "@google/genai";
import type { SimilarTrackCandidate } from "./deezer-similar";
import type { RawCandidate, SeedTrack, TrackOrigin } from "./types";

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

function getModelName(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
}

export interface HybridCurationResult {
  origin: TrackOrigin;
  language: string;
  vibeTags: string[];
  playlistTitle: string;
  subtitle: string;
  candidates: RawCandidate[];
}

/**
 * Classifies the seed track (strict BR vs INTL), filters Deezer similar candidates by origin/vibe,
 * and fills the remaining pool up to targetCount + 6 reserve tracks using Gemini.
 */
export async function curateHybridPlaylist({
  seedTitle,
  seedArtist,
  similarCandidates,
  targetCount,
}: {
  seedTitle: string;
  seedArtist: string;
  similarCandidates: SimilarTrackCandidate[];
  targetCount: number;
}): Promise<HybridCurationResult> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      "GEMINI_API_KEY não configurada. Adicione sua chave gratuita do Google AI Studio no .env.local."
    );
  }

  const desiredTotal = targetCount + 8; // extra buffer for deduplication + 6 swap reserve tracks
  const similarText =
    similarCandidates.length > 0
      ? similarCandidates
          .slice(0, 35)
          .map((c, idx) => `${idx + 1}. ${c.artist} - ${c.title}`)
          .join("\n")
      : "(Nenhum candidato retornado pelo catálogo Deezer)";

  const prompt = `Você é um curador musical especialista em similaridade sonora, cena cultural e criação de playlists.

Música base (semente):
- Música: "${seedTitle}"
- Artista: "${seedArtist}"

Candidatos iniciais do catálogo Deezer Radio & Artistas Relacionados (podem conter ruído ou misturar países):
${similarText}

TAREFA E REGRAS ESTRITAS:
1. Classifique a música base quanto à origem:
   - "BR" se for música brasileira (cantada em português brasileiro, MPB, pop BR, funk, sertanejo, pagode, trap/rap BR, rock nacional, brega, piseiro, etc., ou instrumental/eletrônica de artista brasileiro).
   - "INTL" se for música internacional (inglês, espanhol, coreano/K-pop, japonês, francês, etc., de artista não brasileiro).
2. REGRA INVIOLÁVEL DE ORIGEM:
   - Se a música base for "BR", TODAS as faixas recomendadas DEVEM ser brasileiras ("BR"). Não inclua nenhuma música gringa!
   - Se a música base for "INTL", TODAS as faixas recomendadas DEVEM ser internacionais ("INTL") coerentes com o idioma e a cena da música base (ex: se for K-pop, priorize K-pop/pop asiático ou colaborações na mesma cena; se for pop/indie em inglês, mantenha internacional). Não inclua músicas brasileiras!
3. Aproveite primeiro os melhores candidatos do catálogo Deezer que respeitem a regra de origem e combinem sonoramente (vibe, BPM, época, gênero, energia), e complete com recomendações reais e conhecidas (sem inventar músicas inexistentes).
4. Retorne exatamente ${desiredTotal} músicas únicas (sem incluir a música base "${seedTitle}" de "${seedArtist}"), com no máximo 2 músicas do mesmo artista.
5. Crie um título curto, estiloso e fofo em português para a playlist (máx. 42 caracteres) e um subtítulo curto (máx. 80 caracteres).`;

  const response = await ai.models.generateContent({
    model: getModelName(),
    contents: prompt,
    config: {
      temperature: 0.65,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          origin: { type: Type.STRING, enum: ["BR", "INTL"] },
          language: { type: Type.STRING },
          vibeTags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          playlistTitle: { type: Type.STRING },
          subtitle: { type: Type.STRING },
          tracks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                artist: { type: Type.STRING },
                origin: { type: Type.STRING, enum: ["BR", "INTL"] },
                source: { type: Type.STRING, enum: ["deezer", "gemini"] },
              },
              required: ["title", "artist", "origin", "source"],
            },
          },
        },
        required: ["origin", "language", "vibeTags", "playlistTitle", "subtitle", "tracks"],
      },
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error("A IA não retornou recomendações. Tente novamente.");
  }

  const parsed = JSON.parse(text) as {
    origin: TrackOrigin;
    language: string;
    vibeTags: string[];
    playlistTitle: string;
    subtitle: string;
    tracks: Array<{
      title: string;
      artist: string;
      origin: TrackOrigin;
      source: "deezer" | "gemini";
    }>;
  };

  return {
    origin: parsed.origin,
    language: parsed.language,
    vibeTags: (parsed.vibeTags ?? []).slice(0, 4),
    playlistTitle: parsed.playlistTitle || `Vibe de ${seedTitle}`,
    subtitle: parsed.subtitle || `Faixas escolhidas a partir de ${seedArtist}`,
    candidates: (parsed.tracks ?? []).map((t) => ({
      title: t.title,
      artist: t.artist,
      origin: t.origin,
      source: t.source,
    })),
  };
}

/**
 * Generates fresh swap candidates respecting strict origin/language and excluding already seen tracks.
 */
export async function generateSwapTracks({
  seed,
  exclude,
  count = 6,
}: {
  seed: SeedTrack;
  exclude: Array<{ title: string; artist: string }>;
  count?: number;
}): Promise<RawCandidate[]> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error("GEMINI_API_KEY não configurada.");
  }

  const excludeList = exclude
    .slice(0, 60)
    .map((t) => `- ${t.artist} - ${t.title}`)
    .join("\n");

  const originRule =
    seed.origin === "BR"
      ? 'TODAS as faixas DEVEM ser brasileiras ("BR").'
      : `TODAS as faixas DEVEM ser internacionais ("INTL") coerentes com o idioma "${seed.language}" e cena da faixa base.`;

  const prompt = `Sugira ${count + 2} músicas reais e populares/semelhantes para substituir faixas em uma playlist inspirada em:
- Música base: "${seed.title}" - "${seed.artist}"
- Origem obrigatória: ${seed.origin} (${originRule})
- Vibe: ${seed.vibeTags.join(", ") || "semelhante à faixa base"}

NÃO repita a música base nem nenhuma das faixas abaixo:
${excludeList || "(nenhuma)"}`;

  const response = await ai.models.generateContent({
    model: getModelName(),
    contents: prompt,
    config: {
      temperature: 0.75,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          tracks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                artist: { type: Type.STRING },
                origin: { type: Type.STRING, enum: ["BR", "INTL"] },
              },
              required: ["title", "artist", "origin"],
            },
          },
        },
        required: ["tracks"],
      },
    },
  });

  const text = response.text;
  if (!text) return [];

  const parsed = JSON.parse(text) as {
    tracks: Array<{ title: string; artist: string; origin: TrackOrigin }>;
  };

  return (parsed.tracks ?? []).map((t) => ({
    title: t.title,
    artist: t.artist,
    origin: t.origin,
    source: "gemini",
  }));
}

/**
 * Extracts clean artist and track name from ambiguous YouTube video titles when needed.
 */
export async function refineYouTubeSeedMetadata(
  videoTitle: string,
  channelTitle?: string
): Promise<{ artist: string; title: string } | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  try {
    const response = await ai.models.generateContent({
      model: getModelName(),
      contents: `Extraia o nome exato do artista principal e o título limpo da música (sem "(Official Video)", "feat.", etc.) a partir deste vídeo do YouTube:
Título: "${videoTitle}"
Canal: "${channelTitle ?? ""}"`,
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            artist: { type: Type.STRING },
            title: { type: Type.STRING },
          },
          required: ["artist", "title"],
        },
      },
    });
    if (!response.text) return null;
    const parsed = JSON.parse(response.text) as { artist?: string; title?: string };
    if (parsed.artist && parsed.title) {
      return { artist: parsed.artist, title: parsed.title };
    }
    return null;
  } catch {
    return null;
  }
}
