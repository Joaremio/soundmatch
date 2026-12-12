import { describe, expect, it } from "vitest";
import { parseGroqRefineJson, parseGroqSwapJson } from "@/lib/groq";

describe("groq JSON parsers", () => {
  it("parses valid Groq refinement JSON including markdown-fenced payloads", () => {
    const raw = `\`\`\`json
    {
      "origin": "INTL",
      "language": "en",
      "vibeTags": ["Synth-Pop", "Upbeat", "2019"],
      "playlistTitle": "Verão Elétrico ♡",
      "subtitle": "Pop vibrante na vibe de Cruel Summer",
      "tracks": [
        {
          "title": "Run Away With Me",
          "artist": "Carly Rae Jepsen",
          "origin": "INTL",
          "reason": "Synth-pop eufórico"
        },
        {
          "title": "Physical",
          "artist": "Dua Lipa",
          "origin": "INTL",
          "reason": "Batida pop intensa"
        }
      ]
    }
    \`\`\``;

    const parsed = parseGroqRefineJson(raw);
    expect(parsed.origin).toBe("INTL");
    expect(parsed.playlistTitle).toBe("Verão Elétrico ♡");
    expect(parsed.tracks).toHaveLength(2);
    expect(parsed.tracks[0]?.artist).toBe("Carly Rae Jepsen");
  });

  it("parses valid Groq swap JSON into RawCandidate items", () => {
    const raw = JSON.stringify({
      tracks: [
        {
          title: "Chico",
          artist: "Luísa Sonza",
          origin: "BR",
          reason: "Mesma vibe MPB Pop",
        },
      ],
    });

    const swapped = parseGroqSwapJson(raw);
    expect(swapped).toHaveLength(1);
    expect(swapped[0]).toMatchObject({
      title: "Chico",
      artist: "Luísa Sonza",
      origin: "BR",
      reason: "Mesma vibe MPB Pop",
      source: "groq",
    });
  });

  it("throws on malformed JSON or missing required fields", () => {
    expect(() => parseGroqRefineJson("not json")).toThrow();
    expect(() =>
      parseGroqRefineJson(JSON.stringify({ origin: "INTL", tracks: [] }))
    ).toThrow();
    expect(() =>
      parseGroqSwapJson(JSON.stringify({ tracks: [] }))
    ).toThrow();
  });
});
