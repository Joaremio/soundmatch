import { describe, expect, it } from "vitest";
import { decodeSharePayload, encodeSharePayload } from "@/lib/share-codec";
import type { PlaylistTrack, SeedTrack } from "@/lib/types";

const sampleSeed: SeedTrack = {
  title: "Chico",
  artist: "Luísa Sonza",
  source: "spotify",
  sourceUrl: "https://open.spotify.com/track/4iV5W9uYEdYUVa79Axb7Rh",
  origin: "BR",
  language: "pt-BR",
  vibeTags: ["MPB Pop", "Romântica"],
};

function makeTracks(count: number): PlaylistTrack[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `trk-${i}`,
    title: `Música Brasileira ${i + 1}`,
    artist: `Artista ${i + 1}`,
    deezerId: `${100000 + i}`,
    coverUrl: "https://cdn-images.dzcdn.net/images/cover/abc/500x500.jpg",
    previewUrl: "https://cdns-preview.dzcdn.net/stream/sample.mp3",
  }));
}

describe("share-codec", () => {
  it.each([10, 15, 20])(
    "encodes and decodes %i-track playlists accurately and compactly",
    (count) => {
      const encoded = encodeSharePayload({
        title: "Noite Rosa BR ♡",
        subtitle: "Inspirada em Chico",
        seed: sampleSeed,
        tracks: makeTracks(count),
      });

      expect(encoded.length).toBeLessThan(2500);

      const decoded = decodeSharePayload(`#p=${encoded}`);
      expect(decoded).not.toBeNull();
      expect(decoded?.title).toBe("Noite Rosa BR ♡");
      expect(decoded?.seed.origin).toBe("BR");
      expect(decoded?.tracks).toHaveLength(count);
      expect(decoded?.tracks[0]?.deezerId).toBe("100000");
    }
  );

  it("returns null for tampered or empty hash strings", () => {
    expect(decodeSharePayload("")).toBeNull();
    expect(decodeSharePayload("#p=invalid_corrupted_payload")).toBeNull();
  });
});
