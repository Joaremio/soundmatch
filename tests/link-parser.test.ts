import { describe, expect, it } from "vitest";
import {
  cleanYouTubeTitle,
  InvalidMusicLinkError,
  parseMusicLink,
} from "@/lib/link-parser";

describe("parseMusicLink", () => {
  it("parses standard and localized Spotify track URLs", () => {
    const res1 = parseMusicLink(
      "https://open.spotify.com/track/4iV5W9uYEdYUVa79Axb7Rh?si=abc123"
    );
    expect(res1).toEqual({
      platform: "spotify",
      id: "4iV5W9uYEdYUVa79Axb7Rh",
      canonicalUrl: "https://open.spotify.com/track/4iV5W9uYEdYUVa79Axb7Rh",
    });

    const res2 = parseMusicLink(
      "Escuta essa música: https://open.spotify.com/intl-pt/track/1BxfuPKGuaTgP7aM0Bbdwr"
    );
    expect(res2.platform).toBe("spotify");
    expect(res2.id).toBe("1BxfuPKGuaTgP7aM0Bbdwr");
  });

  it("recognizes short spotify.link URLs", () => {
    const res = parseMusicLink("https://spotify.link/abcDEF123");
    expect(res.platform).toBe("spotify");
    expect(res.isShortLink).toBe(true);
  });

  it("parses YouTube, youtu.be, Shorts and YouTube Music URLs", () => {
    expect(
      parseMusicLink("https://music.youtube.com/watch?v=gQlMMD8auMs&si=xyz")
    ).toEqual({
      platform: "youtube",
      id: "gQlMMD8auMs",
      canonicalUrl: "https://music.youtube.com/watch?v=gQlMMD8auMs",
    });

    expect(parseMusicLink("https://youtu.be/dQw4w9WgXcQ?t=12")).toEqual({
      platform: "youtube",
      id: "dQw4w9WgXcQ",
      canonicalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });

    expect(parseMusicLink("https://www.youtube.com/shorts/abcdefghijk")).toEqual({
      platform: "youtube",
      id: "abcdefghijk",
      canonicalUrl: "https://www.youtube.com/watch?v=abcdefghijk",
    });
  });

  it("rejects non-Spotify/YouTube links and non-track Spotify links", () => {
    expect(() => parseMusicLink("https://music.apple.com/track/123")).toThrow(
      InvalidMusicLinkError
    );
    expect(() =>
      parseMusicLink("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M")
    ).toThrow(InvalidMusicLinkError);
    expect(() => parseMusicLink("apenas texto sem link")).toThrow(
      InvalidMusicLinkError
    );
  });
});

describe("cleanYouTubeTitle", () => {
  it("extracts artist and clean title from standard YouTube Music Video titles", () => {
    const res = cleanYouTubeTitle(
      "BLACKPINK - 'Pink Venom' M/V (Official Music Video)"
    );
    expect(res.artist).toBe("BLACKPINK");
    expect(res.title).toContain("Pink Venom");
    expect(res.confident).toBe(true);
  });

  it("strips - Topic and VEVO from channel fallback when separator is absent", () => {
    const res = cleanYouTubeTitle("Evidências (Ao Vivo)", "Chitãozinho & Xororó - Topic");
    expect(res.artist).toBe("Chitãozinho & Xororó");
    expect(res.title).toBe("Evidências");
    expect(res.confident).toBe(true);
  });
});
