import { describe, expect, it } from "vitest";
import {
  computeBpmScore,
  computeGainScore,
  computeYearScore,
  scoreAndRankCandidates,
} from "@/lib/similarity-scorer";
import type { SeedAudioProfile } from "@/lib/types";

describe("similarity-scorer", () => {
  it("scores close BPM and half-time/double-time BPM accurately", () => {
    expect(computeBpmScore(170, 168)).toBe(20);
    expect(computeBpmScore(170, 85)).toBe(20); // half-time equivalence
    expect(computeBpmScore(85, 170)).toBe(20); // double-time equivalence
    expect(computeBpmScore(170, 120)).toBeLessThan(0); // large mismatch penalized
  });

  it("scores release era and gain proximity", () => {
    expect(computeYearScore(2019, 2020)).toBe(10);
    expect(computeYearScore(2019, 1985, false)).toBe(-5);
    expect(computeYearScore(2019, 1985, true)).toBe(0); // strong co-occurrence softens penalty

    expect(computeGainScore(-5.2, -5.8)).toBe(10);
    expect(computeGainScore(-5.2, -14.0)).toBe(-4);
  });

  it("ranks track-level co-occurrence and matching audio profile above generic radio", () => {
    const seedProfile: SeedAudioProfile = {
      bpm: 170,
      gain: -5.5,
      releaseYear: 2019,
      genres: ["Pop"],
    };

    const ranked = scoreAndRankCandidates({
      seedProfile,
      relatedArtistKeys: new Set(["olivia rodrigo", "selena gomez"]),
      candidates: [
        {
          title: "Random Old Ballad",
          artist: "Unrelated Artist",
          origin: "INTL",
          source: "deezer",
          bpm: 118,
          gain: -14,
          releaseYear: 1996,
        },
        {
          title: "Run Away With Me",
          artist: "Carly Rae Jepsen",
          origin: "INTL",
          source: "listenbrainz",
          listenBrainzScore: 0.9,
          playlistHits: 3,
          bpm: 119,
          gain: -5.0,
          releaseYear: 2015,
        },
        {
          title: "deja vu",
          artist: "Olivia Rodrigo",
          origin: "INTL",
          source: "playlist",
          playlistHits: 2,
          bpm: 180,
          gain: -6.0,
          releaseYear: 2021,
        },
      ],
    });

    expect(ranked[0]?.artist).toBe("Olivia Rodrigo");
    expect(ranked[1]?.artist).toBe("Carly Rae Jepsen");
    expect(ranked[2]?.title).toBe("Random Old Ballad");
    expect(ranked[0]?.totalScore).toBeGreaterThan(ranked[2]?.totalScore ?? 0);
  });
});
