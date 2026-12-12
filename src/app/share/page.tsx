"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Heart, Loader2, Sparkles } from "lucide-react";
import { AudioPreviewBar } from "@/components/AudioPreviewBar";
import { ExportSheet } from "@/components/ExportSheet";
import { PlaylistView } from "@/components/PlaylistView";
import { decodeSharePayload } from "@/lib/share-codec";
import type { PlaylistTrack } from "@/lib/types";
import { usePlaylistWorkspace } from "@/lib/use-playlist-workspace";

export default function SharePage() {
  const [loading, setLoading] = useState(true);
  const [invalidLink, setInvalidLink] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const {
    playlist,
    setPlaylist,
    swappingTrackId,
    currentTrack,
    isPlaying,
    progress,
    statusMessage,
    togglePreview,
    toggleCurrentPlay,
    stopPreview,
    removeTrack,
    swapTrack,
  } = usePlaylistWorkspace();

  useEffect(() => {
    if (typeof window === "undefined") return;

    const hash = window.location.hash;
    const decoded = decodeSharePayload(hash);
    if (!decoded) {
      setInvalidLink(true);
      setLoading(false);
      return;
    }

    setPlaylist({ ...decoded, reservePool: [] });
    setLoading(false);

    // Re-hydrate fresh 30s previews & high-res covers in background
    fetch("/api/tracks/hydrate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tracks: decoded.tracks.map((t) => ({
          id: t.id,
          title: t.title,
          artist: t.artist,
          deezerId: t.deezerId,
          spotifyId: t.spotifyId,
          youtubeId: t.youtubeId,
        })),
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { tracks?: PlaylistTrack[] } | null) => {
        if (data?.tracks) {
          setPlaylist((prev) => (prev ? { ...prev, tracks: data.tracks! } : null));
        }
      })
      .catch(() => {
        // Keep base metadata if hydration fails
      });
  }, [setPlaylist]);

  return (
    <main className="safe-top mx-auto min-h-dvh w-full max-w-md px-4 pb-10">
      <header className="mb-4 flex items-center justify-between pt-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full border border-[#FF6EC7]/30 bg-[#1B1126] px-3 py-1.5 text-xs font-semibold text-[#FFC2E2] hover:border-[#FF2E93]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Criar outra
        </Link>

        <div className="flex items-center gap-1.5">
          <Heart className="h-4 w-4 fill-[#FF2E93] text-[#FF2E93]" />
          <span className="font-display text-base font-bold text-[#FFF5FA]">
            SoundMatch
          </span>
        </div>
      </header>

      {statusMessage && (
        <div className="mb-4 rounded-2xl border border-[#FF6EC7]/40 bg-[#271330] px-3.5 py-2.5 text-xs text-[#FFC2E2]">
          {statusMessage}
        </div>
      )}

      {loading && (
        <div className="glass-card flex flex-col items-center justify-center rounded-3xl p-10 text-center">
          <Loader2 className="mb-3 h-7 w-7 animate-spin text-[#FF2E93]" />
          <p className="text-sm font-semibold text-[#FFF5FA]">
            Abrindo sua playlist compartilhada...
          </p>
        </div>
      )}

      {invalidLink && !loading && (
        <div className="glass-card rounded-3xl p-6 text-center">
          <Sparkles className="mx-auto mb-3 h-7 w-7 text-[#FF6EC7]" />
          <h1 className="font-display text-lg font-bold text-[#FFF5FA]">
            Link incompleto ou inválido
          </h1>
          <p className="mt-1.5 text-xs text-[#C9A9BE]">
            Peça para enviar o link novamente ou crie uma nova playlist a partir de
            qualquer música!
          </p>
          <Link
            href="/"
            className="pink-gradient-btn font-display mt-4 inline-flex items-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-bold text-white"
          >
            Criar nova playlist ♡
          </Link>
        </div>
      )}

      {playlist && !loading && (
        <PlaylistView
          playlist={playlist}
          currentTrackId={currentTrack?.id ?? null}
          isPlaying={isPlaying}
          swappingTrackId={swappingTrackId}
          onTitleChange={(title) =>
            setPlaylist((prev) => (prev ? { ...prev, title } : null))
          }
          onTogglePreview={togglePreview}
          onSwapTrack={swapTrack}
          onRemoveTrack={removeTrack}
          onOpenExport={() => setExportOpen(true)}
        />
      )}

      <AudioPreviewBar
        track={currentTrack}
        isPlaying={isPlaying}
        progress={progress}
        onTogglePlay={toggleCurrentPlay}
        onClose={stopPreview}
      />

      <ExportSheet
        open={exportOpen}
        playlist={playlist}
        onClose={() => setExportOpen(false)}
      />
    </main>
  );
}
