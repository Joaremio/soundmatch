"use client";

import { useEffect, useState } from "react";
import { ClipboardPaste, Disc3, Heart, Loader2, Sparkles } from "lucide-react";
import { AudioPreviewBar } from "@/components/AudioPreviewBar";
import { ExportSheet } from "@/components/ExportSheet";
import { InstallPwaBanner } from "@/components/InstallPwaBanner";
import { PlaylistView } from "@/components/PlaylistView";
import type { PlaylistSize } from "@/lib/types";
import { usePlaylistWorkspace } from "@/lib/use-playlist-workspace";

const PLAYLIST_SIZES: PlaylistSize[] = [10, 15, 20];

export default function HomePage() {
  const [linkInput, setLinkInput] = useState("");
  const [count, setCount] = useState<PlaylistSize>(15);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const {
    playlist,
    setPlaylist,
    swappingTrackId,
    currentTrack,
    isPlaying,
    progress,
    statusMessage,
    setStatusMessage,
    togglePreview,
    toggleCurrentPlay,
    stopPreview,
    removeTrack,
    swapTrack,
  } = usePlaylistWorkspace();

  // Capture Android Share Target params
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);

    const sharedCandidate =
      params.get("shared_url") || params.get("shared_text") || "";
    if (sharedCandidate) {
      setLinkInput(sharedCandidate);
    }
  }, []);

  async function handlePasteFromClipboard() {
    setErrorMsg(null);
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setLinkInput(text.trim());
      } else {
        setErrorMsg("Sua área de transferência está vazia.");
      }
    } catch {
      setErrorMsg("Toque no campo e cole manualmente o link copiado.");
    }
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!linkInput.trim()) {
      setErrorMsg("Cole o link de uma música do Spotify ou YouTube / YouTube Music.");
      return;
    }

    stopPreview();
    setLoading(true);
    setErrorMsg(null);
    setStatusMessage(null);

    try {
      const res = await fetch("/api/playlist/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: linkInput.trim(), count }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Não foi possível criar a playlist.");
      }
      setPlaylist(data.playlist);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao gerar sua playlist."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="safe-top mx-auto min-h-dvh w-full max-w-md px-4 pb-10">
      {/* Header */}
      <header className="mb-4 flex items-center justify-between pt-2">
        <div className="flex items-center gap-2.5">
          <div className="pink-gradient-btn flex h-10 w-10 items-center justify-center rounded-2xl text-white">
            <Heart className="h-5 w-5 fill-current" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#FFF5FA]">
              SoundMatch <span className="sparkle-pulse inline-block text-[#FF6EC7]">✦</span>
            </h1>
            <p className="text-[11px] text-[#C9A9BE]">
              Sua música → playlist perfeita
            </p>
          </div>
        </div>
      </header>

      <InstallPwaBanner />

      {/* Generator Card */}
      <form onSubmit={handleGenerate} className="glass-card mb-5 rounded-3xl p-4">
        <div className="mb-2 flex items-center justify-between">
          <label
            htmlFor="music-link-input"
            className="text-xs font-semibold text-[#FFC2E2]"
          >
            Link do Spotify ou YouTube / YT Music
          </label>
          <button
            type="button"
            onClick={handlePasteFromClipboard}
            className="inline-flex items-center gap-1 rounded-full border border-[#FF6EC7]/35 bg-[#231433] px-2.5 py-1 text-[11px] font-semibold text-[#FFC2E2] transition hover:border-[#FF2E93] active:scale-95"
          >
            <ClipboardPaste className="h-3 w-3" />
            Colar
          </button>
        </div>

        <input
          id="music-link-input"
          type="url"
          inputMode="url"
          value={linkInput}
          onChange={(e) => setLinkInput(e.target.value)}
          placeholder="https://open.spotify.com/track/... ou music.youtube.com/..."
          className="w-full rounded-2xl border border-[#FF6EC7]/30 bg-[#0D0814] px-3.5 py-3 text-sm text-[#FFF5FA] placeholder:text-[#C9A9BE]/45 focus:border-[#FF2E93] focus:outline-none"
        />

        {/* Quick size selector */}
        <div className="mt-3.5 flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#C9A9BE]">
            Tamanho da playlist
          </span>
          <div className="flex items-center gap-1.5 rounded-2xl border border-[#FF6EC7]/20 bg-[#0E0916] p-1">
            {PLAYLIST_SIZES.map((size) => {
              const active = count === size;
              return (
                <button
                  key={size}
                  type="button"
                  onClick={() => setCount(size)}
                  className={`font-display rounded-xl px-3 py-1 text-xs font-bold transition ${
                    active
                      ? "pink-gradient-btn text-white"
                      : "text-[#C9A9BE] hover:text-white"
                  }`}
                >
                  {size}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="pink-gradient-btn font-display mt-4 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-base font-bold text-white transition active:scale-[0.98] disabled:opacity-70"
        >
          {loading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Procurando músicas parecidas...
            </>
          ) : (
            <>
              <Sparkles className="h-5 w-5" />
              Criar Playlist ♡
            </>
          )}
        </button>

        {errorMsg && (
          <div className="mt-3 rounded-2xl border border-rose-500/40 bg-rose-950/55 px-3.5 py-2.5 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {statusMessage && !errorMsg && (
          <div className="mt-3 rounded-2xl border border-[#FF6EC7]/40 bg-[#271330] px-3.5 py-2.5 text-xs text-[#FFC2E2]">
            {statusMessage}
          </div>
        )}
      </form>

      {/* Empty state */}
      {!playlist && !loading && (
        <div className="glass-card rounded-3xl p-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full border border-[#FF2E93]/40 bg-[#FF2E93]/15 text-[#FF6EC7]">
            <Disc3 className="h-7 w-7" />
          </div>
          <h2 className="font-display text-lg font-bold text-[#FFF5FA]">
            Pronta para descobrir novas faixas?
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#C9A9BE]">
            Música brasileira gera uma playlist 100% brasileira; música internacional
            gera uma playlist internacional na mesma vibe. Ouça prévias de 30s,
            troque o que não curtir e exporte direto!
          </p>
        </div>
      )}

      {/* Generated playlist */}
      {playlist && (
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
