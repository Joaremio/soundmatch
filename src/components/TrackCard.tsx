"use client";

import { Music2, Pause, Play, RefreshCw, X } from "lucide-react";
import type { PlaylistTrack } from "@/lib/types";

interface TrackCardProps {
  track: PlaylistTrack;
  index: number;
  isCurrent: boolean;
  isPlaying: boolean;
  isSwapping: boolean;
  onTogglePreview: (track: PlaylistTrack) => void;
  onSwap: (trackId: string) => void;
  onRemove: (trackId: string) => void;
}

export function TrackCard({
  track,
  index,
  isCurrent,
  isPlaying,
  isSwapping,
  onTogglePreview,
  onSwap,
  onRemove,
}: TrackCardProps) {
  const hasPreview = Boolean(track.previewUrl);

  return (
    <div
      className={`glass-card group flex items-center gap-3 rounded-2xl p-2.5 transition duration-200 ${
        isCurrent
          ? "border-[#FF2E93]/75 bg-[#241231]/90 shadow-[0_0_24px_rgba(255,46,147,0.28)]"
          : "hover:border-[#FF6EC7]/45"
      }`}
    >
      <button
        type="button"
        disabled={!hasPreview}
        onClick={() => onTogglePreview(track)}
        aria-label={
          hasPreview
            ? isPlaying
              ? `Pausar ${track.title}`
              : `Ouvir prévia de ${track.title}`
            : `Sem prévia disponível para ${track.title}`
        }
        className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[#FF6EC7]/25 bg-[#1B1026] focus:outline-none disabled:cursor-default"
      >
        {track.coverUrl ? (
          <img
            src={track.coverUrl}
            alt={`${track.title} - ${track.artist}`}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[#FF6EC7]/70">
            <Music2 className="h-5 w-5" />
          </div>
        )}

        {hasPreview && (
          <div
            className={`absolute inset-0 flex items-center justify-center bg-black/45 transition ${
              isCurrent ? "opacity-100" : "opacity-85 group-hover:opacity-100"
            }`}
          >
            {isPlaying ? (
              <div className="flex items-center gap-1 rounded-full bg-[#FF2E93] px-2 py-1 text-white shadow">
                <Pause className="h-3.5 w-3.5 fill-current" />
                <span className="inline-flex h-2.5 items-end gap-0.5">
                  <span className="eq-bar h-2.5 w-0.5 rounded-full bg-white" />
                  <span className="eq-bar h-2.5 w-0.5 rounded-full bg-white" />
                  <span className="eq-bar h-2.5 w-0.5 rounded-full bg-white" />
                </span>
              </div>
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0B0810]/80 text-[#FFC2E2] ring-1 ring-[#FF6EC7]/60">
                <Play className="h-3.5 w-3.5 translate-x-0.5 fill-current" />
              </div>
            )}
          </div>
        )}
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="font-display text-[11px] font-semibold text-[#FF6EC7]/85">
            {String(index + 1).padStart(2, "0")}
          </span>
          <h3 className="truncate text-sm font-semibold text-[#FFF5FA]">
            {track.title}
          </h3>
        </div>
        <p className="truncate text-xs text-[#C9A9BE]">{track.artist}</p>
        {track.matchReason ? (
          <span className="mt-0.5 inline-block text-[10px] font-medium text-[#FF6EC7]/90">
            ✦ {track.matchReason}
          </span>
        ) : !hasPreview ? (
          <span className="mt-0.5 inline-block text-[10px] text-[#C9A9BE]/65">
            Prévia indisponível
          </span>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => onSwap(track.id)}
          disabled={isSwapping}
          title="Trocar faixa por outra parecida"
          aria-label={`Trocar ${track.title}`}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#FF6EC7]/25 bg-[#1E132B] text-[#FFC2E2] transition hover:border-[#FF2E93]/60 hover:bg-[#FF2E93]/20 active:scale-95 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${isSwapping ? "animate-spin text-[#FF2E93]" : ""}`} />
        </button>

        <button
          type="button"
          onClick={() => onRemove(track.id)}
          title="Remover faixa"
          aria-label={`Remover ${track.title}`}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#1B1126] text-[#C9A9BE] transition hover:border-[#FF2E93]/50 hover:bg-[#FF2E93]/15 hover:text-[#FFF5FA] active:scale-95"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
