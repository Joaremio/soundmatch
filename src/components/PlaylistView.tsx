"use client";

import { Disc3, Pencil, Share2, Sparkles } from "lucide-react";
import type { GeneratedPlaylist, PlaylistTrack } from "@/lib/types";
import { TrackCard } from "./TrackCard";

interface PlaylistViewProps {
  playlist: GeneratedPlaylist;
  currentTrackId: string | null;
  isPlaying: boolean;
  swappingTrackId: string | null;
  onTitleChange: (title: string) => void;
  onTogglePreview: (track: PlaylistTrack) => void;
  onSwapTrack: (trackId: string) => void;
  onRemoveTrack: (trackId: string) => void;
  onOpenExport: () => void;
}

export function PlaylistView({
  playlist,
  currentTrackId,
  isPlaying,
  swappingTrackId,
  onTitleChange,
  onTogglePreview,
  onSwapTrack,
  onRemoveTrack,
  onOpenExport,
}: PlaylistViewProps) {
  const originBadge =
    playlist.seed.origin === "BR" ? "🇧🇷 Playlist Brasileira" : "🌎 Playlist Internacional";

  return (
    <section className="space-y-4 pb-28">
      {/* Seed card */}
      <div className="glass-card rounded-3xl p-4">
        <div className="flex items-center gap-3.5">
          <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-[#FF2E93]/50 bg-[#1D1229] shadow-[0_0_20px_rgba(255,46,147,0.3)]">
            {playlist.seed.coverUrl ? (
              <img
                src={playlist.seed.coverUrl}
                alt={playlist.seed.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[#FF6EC7]">
                <Disc3 className="h-7 w-7" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center rounded-full border border-[#FF2E93]/45 bg-[#FF2E93]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#FFC2E2]">
                {originBadge}
              </span>
              <span className="inline-flex items-center rounded-full border border-[#E9B8FF]/30 bg-[#E9B8FF]/10 px-2 py-0.5 text-[10px] font-medium text-[#E9B8FF]">
                {playlist.seed.source === "spotify" ? "Via Spotify" : "Via YouTube"}
              </span>
            </div>
            <p className="truncate text-sm font-bold text-[#FFF5FA]">
              {playlist.seed.title}
            </p>
            <p className="truncate text-xs text-[#C9A9BE]">{playlist.seed.artist}</p>
          </div>
        </div>

        {(playlist.seed.vibeTags.length > 0 || playlist.seed.audioProfile) && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {playlist.seed.audioProfile?.bpm && (
              <span className="rounded-full border border-[#FF2E93]/40 bg-[#FF2E93]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#FFC2E2]">
                ♩ {Math.round(playlist.seed.audioProfile.bpm)} BPM
              </span>
            )}
            {playlist.seed.audioProfile?.releaseYear && (
              <span className="rounded-full border border-[#E9B8FF]/30 bg-[#E9B8FF]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#E9B8FF]">
                {playlist.seed.audioProfile.releaseYear}
              </span>
            )}
            {playlist.seed.vibeTags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-[#241633] px-2.5 py-0.5 text-[11px] text-[#FFC2E2]/90 ring-1 ring-[#FF6EC7]/20"
              >
                ✦ {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Playlist title & action bar */}
      <div className="glass-card rounded-3xl p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <label
              htmlFor="playlist-title-input"
              className="mb-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#FF6EC7]"
            >
              <Pencil className="h-3 w-3" />
              Nome da playlist
            </label>
            <input
              id="playlist-title-input"
              type="text"
              value={playlist.title}
              maxLength={100}
              onChange={(e) => onTitleChange(e.target.value)}
              className="font-display w-full rounded-xl border border-[#FF6EC7]/25 bg-[#0E0915] px-3 py-2 text-lg font-bold text-[#FFF5FA] focus:border-[#FF2E93] focus:outline-none"
            />
          </div>
        </div>
        <p className="mt-2 text-xs text-[#C9A9BE]">
          {playlist.subtitle} ·{" "}
          <span className="font-semibold text-[#FFC2E2]">
            {playlist.tracks.length} {playlist.tracks.length === 1 ? "faixa" : "faixas"}
          </span>
        </p>

        <button
          type="button"
          onClick={onOpenExport}
          className="pink-gradient-btn font-display mt-3.5 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-base font-semibold text-white transition active:scale-[0.98]"
        >
          <Share2 className="h-4 w-4" />
          Exportar & Compartilhar
          <Sparkles className="h-4 w-4" />
        </button>
      </div>

      {/* Tracks list */}
      <div className="space-y-2.5">
        {playlist.tracks.map((track, index) => (
          <TrackCard
            key={track.id}
            track={track}
            index={index}
            isCurrent={currentTrackId === track.id}
            isPlaying={currentTrackId === track.id && isPlaying}
            isSwapping={swappingTrackId === track.id}
            onTogglePreview={onTogglePreview}
            onSwap={onSwapTrack}
            onRemove={onRemoveTrack}
          />
        ))}
      </div>
    </section>
  );
}
