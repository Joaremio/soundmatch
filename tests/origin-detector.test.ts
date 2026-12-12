import { describe, expect, it } from "vitest";
import {
  classifyCandidateOrigin,
  hasBrazilianGenre,
  hasNonLatinScript,
  hasPortugueseMarkers,
} from "@/lib/origin-detector";

describe("origin-detector", () => {
  it("detects Brazilian genres and Portuguese markers", () => {
    expect(hasBrazilianGenre(["Pop", "Sertanejo"])).toBe(true);
    expect(hasBrazilianGenre(["MPB", "Bossa Nova"])).toBe(true);
    expect(hasBrazilianGenre(["K-Pop", "Dance"])).toBe(false);

    expect(hasPortugueseMarkers("Coração Cachorro")).toBe(true);
    expect(hasPortugueseMarkers("Chico (Ao Vivo)")).toBe(true);
    expect(hasPortugueseMarkers("Pink Venom")).toBe(false);

    expect(hasNonLatinScript("블랙핑크")).toBe(true);
    expect(hasNonLatinScript("Anitta")).toBe(false);
  });

  it("enforces BR -> BR and filters obvious international intruders", () => {
    expect(
      classifyCandidateOrigin({
        title: "Poesia Acústica #6",
        artist: "Pineapple StormTv",
        seedOrigin: "BR",
      })
    ).toBe("BR");

    expect(
      classifyCandidateOrigin({
        title: "Pink Venom",
        artist: "BLACKPINK",
        seedOrigin: "BR",
      })
    ).toBe("INTL");

    expect(
      classifyCandidateOrigin({
        title: "Te Quiero Mucho",
        artist: "Artista Latino",
        seedOrigin: "BR",
      })
    ).toBe("INTL");
  });

  it("enforces INTL -> INTL and detects Portuguese/Brazilian intruders", () => {
    expect(
      classifyCandidateOrigin({
        title: "As It Was",
        artist: "Harry Styles",
        seedOrigin: "INTL",
      })
    ).toBe("INTL");

    expect(
      classifyCandidateOrigin({
        title: "Saudade e Solidão",
        artist: "Dupla Sertaneja",
        seedOrigin: "INTL",
      })
    ).toBe("BR");
  });
});
