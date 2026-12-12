"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GeneratedPlaylist, PlaylistTrack } from "./types";

const DRAFT_STORAGE_KEY = "soundmatch_oauth_draft";

export interface AuthStatusState {
  spotifyConnected: boolean;
  youtubeConnected: boolean;
}

export function usePlaylistWorkspace() {
  const [playlist, setPlaylist] = useState<GeneratedPlaylist | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusState>({
    spotifyConnected: false,
    youtubeConnected: false,
  });
  const [swappingTrackId, setSwappingTrackId] = useState<string | null>(null);
  const [currentTrack, setCurrentTrack] = useState<PlaylistTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/status", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as AuthStatusState;
        setAuthStatus({
          spotifyConnected: Boolean(data.spotifyConnected),
          youtubeConnected: Boolean(data.youtubeConnected),
        });
      }
    } catch {
      // ignore network glitches
    }
  }, []);

  useEffect(() => {
    refreshAuthStatus();
  }, [refreshAuthStatus]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const stopPreview = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setCurrentTrack(null);
    setIsPlaying(false);
    setProgress(0);
  }, []);

  const togglePreview = useCallback(
    (track: PlaylistTrack) => {
      if (!track.previewUrl) return;

      if (currentTrack?.id === track.id && audioRef.current) {
        if (isPlaying) {
          audioRef.current.pause();
          setIsPlaying(false);
        } else {
          audioRef.current.play().catch(() => setIsPlaying(false));
          setIsPlaying(true);
        }
        return;
      }

      if (audioRef.current) {
        audioRef.current.pause();
      }

      const audio = new Audio(track.previewUrl);
      audioRef.current = audio;
      setCurrentTrack(track);
      setProgress(0);
      setIsPlaying(true);

      audio.ontimeupdate = () => {
        if (audio.duration && Number.isFinite(audio.duration)) {
          setProgress(audio.currentTime / audio.duration);
        }
      };
      audio.onended = () => {
        setIsPlaying(false);
        setProgress(0);
      };
      audio.onerror = () => {
        setIsPlaying(false);
      };

      audio.play().catch(() => {
        setIsPlaying(false);
      });
    },
    [currentTrack, isPlaying]
  );

  const toggleCurrentPlay = useCallback(() => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play().catch(() => setIsPlaying(false));
      setIsPlaying(true);
    }
  }, [isPlaying]);

  const removeTrack = useCallback(
    (trackId: string) => {
      if (currentTrack?.id === trackId) {
        stopPreview();
      }
      setPlaylist((prev) =>
        prev
          ? {
              ...prev,
              tracks: prev.tracks.filter((t) => t.id !== trackId),
            }
          : null
      );
    },
    [currentTrack, stopPreview]
  );

  const swapTrack = useCallback(
    async (trackId: string) => {
      if (!playlist) return;

      const targetIndex = playlist.tracks.findIndex((t) => t.id === trackId);
      if (targetIndex < 0) return;

      if (currentTrack?.id === trackId) {
        stopPreview();
      }

      // Fast path: consume from pre-fetched reservePool
      if (playlist.reservePool.length > 0) {
        const [replacement, ...restReserve] = playlist.reservePool;
        setPlaylist((prev) => {
          if (!prev) return null;
          const nextTracks = [...prev.tracks];
          nextTracks[targetIndex] = replacement;
          return {
            ...prev,
            tracks: nextTracks,
            reservePool: restReserve,
          };
        });
        return;
      }

      // Fetch fresh replacement candidates from server
      setSwappingTrackId(trackId);
      setStatusMessage(null);
      try {
        const exclude = [
          ...playlist.tracks.map((t) => ({ title: t.title, artist: t.artist })),
          ...playlist.reservePool.map((t) => ({ title: t.title, artist: t.artist })),
        ];
        const res = await fetch("/api/playlist/swap", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            seed: playlist.seed,
            exclude,
            count: 6,
          }),
        });
        const data = await res.json();
        if (!res.ok || !Array.isArray(data.candidates) || data.candidates.length === 0) {
          throw new Error(data.error || "Sem novas sugestões disponíveis agora.");
        }

        const [replacement, ...restReserve] = data.candidates as PlaylistTrack[];
        setPlaylist((prev) => {
          if (!prev) return null;
          const nextTracks = [...prev.tracks];
          nextTracks[targetIndex] = replacement;
          return {
            ...prev,
            tracks: nextTracks,
            reservePool: [...prev.reservePool, ...restReserve],
          };
        });
      } catch (err) {
        setStatusMessage(
          err instanceof Error ? err.message : "Erro ao trocar faixa."
        );
      } finally {
        setSwappingTrackId(null);
      }
    },
    [playlist, currentTrack, stopPreview]
  );

  const saveDraftBeforeAuth = useCallback(() => {
    if (!playlist || typeof window === "undefined") return;
    try {
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(playlist));
    } catch {
      // ignore storage quota errors
    }
  }, [playlist]);

  const restoreDraftIfPresent = useCallback((): GeneratedPlaylist | null => {
    if (typeof window === "undefined") return null;
    try {
      const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return null;
      sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      const parsed = JSON.parse(raw) as GeneratedPlaylist;
      setPlaylist(parsed);
      return parsed;
    } catch {
      return null;
    }
  }, []);

  return {
    playlist,
    setPlaylist,
    authStatus,
    refreshAuthStatus,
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
    saveDraftBeforeAuth,
    restoreDraftIfPresent,
  };
}
