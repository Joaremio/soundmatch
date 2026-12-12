import { describe, expect, it } from "vitest";
import { filterAndDedupeTracks } from "@/lib/recommendation-filter";
import type { RawCandidate } from "@/lib/types";

describe("filterAndDedupeTracks", () => {
  it("enforces strict BR -> BR affinity and removes seed, excluded, and duplicates", () => {
    const candidates: RawCandidate[] = [
      { title: "Evidências", artist: "Chitãozinho & Xororó", origin: "BR", source: "gemini" }, // seed
      { title: "Pink Venom", artist: "BLACKPINK", origin: "INTL", source: "deezer" }, // wrong origin!
      { title: "Medley Lud Session", artist: "Ludmilla", origin: "BR", source: "gemini" }, // excluded
      { title: "Poesia Acústica #6", artist: "Pineapple", origin: "BR", source: "gemini" },
      { title: "Poesia Acustica #6 (Ao Vivo)", artist: "Pineapple", origin: "BR", source: "deezer" }, // duplicate normalized
      { title: "Modo Turbo", artist: "Luísa Sonza", origin: "BR", source: "gemini" },
      { title: "Penhasco", artist: "Luísa Sonza", origin: "BR", source: "gemini" },
      { title: "Café da Manhã", artist: "Luísa Sonza", origin: "BR", source: "gemini" }, // > 2 per artist
      { title: "Deixa Alagar", artist: "Grupo Revelação", origin: "BR", source: "deezer" },
      { title: "Aquarela", artist: "Toquinho", origin: "BR", source: "gemini" },
    ];

    const result = filterAndDedupeTracks({
      seedTitle: "Evidências",
      seedArtist: "Chitãozinho & Xororó",
      targetOrigin: "BR",
      candidates,
      targetCount: 3,
      maxPerArtist: 2,
      exclude: [{ title: "Medley Lud Session", artist: "Ludmilla" }],
    });

    expect(result.tracks).toHaveLength(3);
    expect(result.reservePool).toHaveLength(2);
    const all = [...result.tracks, ...result.reservePool];
    expect(all.every((t) => t.origin === "BR")).toBe(true);
    expect(all.some((t) => t.artist === "BLACKPINK")).toBe(false);
    expect(all.some((t) => t.title === "Evidências")).toBe(false);
    expect(all.filter((t) => t.artist === "Luísa Sonza")).toHaveLength(2);
  });

  it("enforces strict INTL -> INTL affinity", () => {
    const candidates: RawCandidate[] = [
      { title: "As It Was", artist: "Harry Styles", origin: "INTL", source: "deezer" },
      { title: "Garota de Ipanema", artist: "Tom Jobim", origin: "BR", source: "deezer" },
      { title: "Kill Bill", artist: "SZA", origin: "INTL", source: "gemini" },
    ];

    const result = filterAndDedupeTracks({
      seedTitle: "Levitating",
      seedArtist: "Dua Lipa",
      targetOrigin: "INTL",
      candidates,
      targetCount: 5,
    });

    expect(result.tracks).toHaveLength(2);
    expect(result.tracks.every((t) => t.origin === "INTL")).toBe(true);
  });
});
