"use client";

import { Pause, Play, Volume2, X } from "lucide-react";
import type { PlaylistTrack } from "@/lib/types";

interface AudioPreviewBarProps {
  track: PlaylistTrack | null;
  isPlaying: boolean;
  progress: number;
  onTogglePlay: () => void;
  onClose: () => void;
}

export function AudioPreviewBar({
  track,
  isPlaying,
  progress,
  onTogglePlay,
  onClose,
}: AudioPreviewBarProps) {
  if (!track) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="glass-card kawaii-glow overflow-hidden rounded-2xl border border-[#FF2E93]/45 bg-[#120B1C]/95">
        <div className="h-1 w-full bg-[#2B173B]">
          <div
            className="h-full bg-gradient-to-r from-[#FF2E93] via-[#FF6EC7] to-[#E9B8FF] transition-[width] duration-150"
            style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }}
          />
        </div>
        <div className="flex items-center gap-3 px-3 py-2.5">
          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-[#FF6EC7]/35 bg-[#1D1229]">
            {track.coverUrl ? (
              <img
                src={track.coverUrl}
                alt={track.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[#FF6EC7]">
                <Volume2 className="h-5 w-5" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-[#FFF5FA]">
                {track.title}
              </span>
              {isPlaying && (
                <span className="inline-flex h-3 items-end gap-0.5" aria-hidden="true">
                  <span className="eq-bar h-3 w-0.5 rounded-full bg-[#FF2E93]" />
                  <span className="eq-bar h-3 w-0.5 rounded-full bg-[#FF6EC7]" />
                  <span className="eq-bar h-3 w-0.5 rounded-full bg-[#FFC2E2]" />
                </span>
              )}
            </div>
            <p className="truncate text-xs text-[#C9A9BE]">
              {track.artist} · Prévia 30s
            </p>
          </div>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? "Pausar prévia" : "Tocar prévia"}
            className="pink-gradient-btn flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white transition active:scale-95"
          >
            {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 translate-x-0.5 fill-current" />}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar player"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#C9A9BE] transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
