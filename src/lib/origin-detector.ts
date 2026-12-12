import type { TrackOrigin } from "./types";

export const BR_GENRE_RE =
  /mpb|sertanejo|funk|pagode|samba|forr[oó]|bossa\s*nova|ax[eé]|brasileir|piseiro|arrocha|brega|pagod[aã]o|trap\s*br/i;

const PORTUGUESE_CHARS_RE = /[ãõçáéíóúâêôà]/i;
const PORTUGUESE_ACCENTS_STRICT_RE = /[ãõç]/i;
const PORTUGUESE_WORDS_RE =
  /\b(?:voc[eê]|cora[cç][aã]o|saudade|n[aã]o|meu|minha|pra|pro|paix[aã]o|noite|vida|beijo|chora|sofr[eê]ncia|solteiro|namorar|desejo|quero|sinto|deixa|gente|menina|garota|ao\s+vivo|ac[uú]stico|part\.|ningu[eé]m|tamb[eé]m|ent[aã]o|amorzinho|madrugada|cacha[cç]a|favela|baile)\b/i;

const NON_LATIN_RE =
  /[\uAC00-\uD7AF\u3040-\u30FF\u4E00-\u9FFF\u0400-\u04FF\u0600-\u06FF\u0E00-\u0E7F]/;

const SPANISH_ONLY_RE =
  /[¿¡ñ]|\b(?:coraz[oó]n|contigo|conmigo|siempre|noche|baila|perreo|te\s+quiero|mi\s+amor|cancion|canci[oó]n|besos|solo\s+t[uú]|por\s+qu[eé])\b/i;

const STRONG_ENGLISH_RE =
  /\b(?:the|you|your|love|night|baby|girl|boy|with|from|this|that|what|when|don't|can't|want|need|feel|back|down|into|heart|dream|crazy|kill|pink|shut|venom|pretty|savage|dance|forever|goodbye|lonely|shadow|tonight|summer|heaven|waiting|without|nothing|something|everything)\b/i;

const musicBrainzCache = new Map<string, string | null>();

export function hasBrazilianGenre(genres: string[]): boolean {
  return genres.some((g) => BR_GENRE_RE.test(g));
}

export function hasPortugueseMarkers(text: string): boolean {
  if (!text) return false;
  return PORTUGUESE_ACCENTS_STRICT_RE.test(text) || PORTUGUESE_WORDS_RE.test(text);
}

export function hasNonLatinScript(text: string): boolean {
  if (!text) return false;
  return NON_LATIN_RE.test(text);
}

export function hasStrongEnglishMarkers(text: string): boolean {
  if (!text) return false;
  if (PORTUGUESE_CHARS_RE.test(text)) return false;
  return STRONG_ENGLISH_RE.test(text);
}

export function hasSpanishOnlyMarkers(text: string): boolean {
  if (!text) return false;
  return SPANISH_ONLY_RE.test(text);
}

function mapCountryToLanguage(countryCode: string): string {
  const code = countryCode.toUpperCase();
  if (code === "BR") return "pt-BR";
  if (code === "KR") return "ko";
  if (code === "JP") return "ja";
  if (code === "FR") return "fr";
  if (["ES", "MX", "CO", "AR", "PR", "CL", "PE"].includes(code)) return "es";
  return "en";
}

/**
 * Looks up the primary artist's country via MusicBrainz (1 cached call per seed artist).
 */
export async function lookupMusicBrainzArtistCountry(
  artist: string
): Promise<string | null> {
  const primary = artist.split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0]?.trim() || artist.trim();
  if (!primary) return null;

  const key = primary.toLowerCase();
  if (musicBrainzCache.has(key)) {
    return musicBrainzCache.get(key) ?? null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const url = `https://musicbrainz.org/ws/2/artist/?query=${encodeURIComponent(
      `artist:"${primary}"`
    )}&fmt=json&limit=3`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "SoundMatch/1.0 (https://soundmatch.app)",
        Accept: "application/json",
      },
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      musicBrainzCache.set(key, null);
      return null;
    }

    const data = (await res.json()) as {
      artists?: Array<{
        score?: number;
        country?: string;
        area?: { name?: string };
      }>;
    };

    const top = data.artists?.find((a) => (a.score ?? 0) >= 80) ?? data.artists?.[0];
    let country: string | null = top?.country?.toUpperCase() || null;
    if (!country && top?.area?.name === "Brazil") {
      country = "BR";
    }

    musicBrainzCache.set(key, country);
    return country;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function detectSeedOrigin({
  title,
  artist,
  genres = [],
}: {
  title: string;
  artist: string;
  genres?: string[];
}): Promise<{ origin: TrackOrigin; language: string }> {
  if (hasBrazilianGenre(genres)) {
    return { origin: "BR", language: "pt-BR" };
  }

  if (hasPortugueseMarkers(`${title} ${artist}`)) {
    return { origin: "BR", language: "pt-BR" };
  }

  const country = await lookupMusicBrainzArtistCountry(artist);
  if (country === "BR") {
    return { origin: "BR", language: "pt-BR" };
  }
  if (country) {
    return { origin: "INTL", language: mapCountryToLanguage(country) };
  }

  return { origin: "INTL", language: "en" };
}

export function classifyCandidateOrigin({
  title,
  artist,
  seedOrigin,
  genres = [],
}: {
  title: string;
  artist: string;
  seedOrigin: TrackOrigin;
  genres?: string[];
}): TrackOrigin {
  if (hasBrazilianGenre(genres)) {
    return "BR";
  }

  if (hasNonLatinScript(title) || hasNonLatinScript(artist)) {
    return "INTL";
  }

  if (seedOrigin === "INTL") {
    if (hasPortugueseMarkers(title) || hasPortugueseMarkers(artist)) {
      return "BR";
    }
    return "INTL";
  }

  // seedOrigin === "BR"
  if (hasPortugueseMarkers(title) || hasPortugueseMarkers(artist)) {
    return "BR";
  }
  if (hasSpanishOnlyMarkers(title)) {
    return "INTL";
  }
  if (hasStrongEnglishMarkers(title)) {
    return "INTL";
  }

  return "BR";
}
