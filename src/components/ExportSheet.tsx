"use client";

import { useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  PlaySquare,
  Share2,
  X,
} from "lucide-react";
import { encodeSharePayload } from "@/lib/share-codec";
import type { GeneratedPlaylist } from "@/lib/types";

interface ExportSheetProps {
  open: boolean;
  playlist: GeneratedPlaylist | null;
  onClose: () => void;
}

export function ExportSheet({ open, playlist, onClose }: ExportSheetProps) {
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [queueResult, setQueueResult] = useState<{
    queueUrl: string;
    matchedCount: number;
    missingTracks: string[];
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  if (!open || !playlist) return null;

  function buildShareUrl(): string {
    if (!playlist) return "";
    const encoded = encodeSharePayload(playlist);
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/share#p=${encoded}`;
  }

  async function handleOpenYouTubeQueue() {
    if (!playlist) return;
    setErrorMsg(null);
    setLoadingQueue(true);
    try {
      const res = await fetch("/api/export/youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: playlist.title,
          description: `Inspirada em ${playlist.seed.title} (${playlist.seed.artist}) · SoundMatch ♡`,
          mode: "quick-queue",
          privacy: "unlisted",
          tracks: playlist.tracks,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Erro ao preparar fila no YouTube.");
      }

      setQueueResult({
        queueUrl: data.queueUrl,
        matchedCount: data.matchedCount,
        missingTracks: data.missingTracks || [],
      });

      window.open(data.queueUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Falha ao abrir fila no YouTube."
      );
    } finally {
      setLoadingQueue(false);
    }
  }

  async function handleShareWhatsApp() {
    if (!playlist) return;
    const shareUrl = buildShareUrl();
    const shareText = `Fiz essa playlist "${playlist.title}" no SoundMatch ♡ inspirada em ${playlist.seed.title}:`;

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: playlist.title,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // user cancelled or fallback to copy
      }
    }

    await handleCopyShareLink();
  }

  async function handleCopyShareLink() {
    const shareUrl = buildShareUrl();
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setErrorMsg("Não foi possível copiar automaticamente. Tente compartilhar.");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="glass-card w-full max-w-md rounded-t-3xl border-x-0 border-b-0 border-t border-[#FF2E93]/50 bg-[#120B1C] p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-[#FF6EC7]/35" />

        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-[#FFF5FA]">
              Exportar Playlist ♡
            </h2>
            <p className="text-xs text-[#C9A9BE]">
              Ouça tudo no YouTube sem login ou mande o link no WhatsApp
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de exportação"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/5 text-[#C9A9BE] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="mb-3 rounded-2xl border border-rose-500/40 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        <div className="space-y-3">
          <button
            type="button"
            onClick={handleOpenYouTubeQueue}
            disabled={loadingQueue}
            className="pink-gradient-btn flex w-full items-center justify-between rounded-2xl px-4 py-3.5 text-left text-white transition active:scale-[0.99] disabled:opacity-65"
          >
            <div>
              <p className="text-sm font-bold">
                Abrir playlist no YouTube (sem login)
              </p>
              <p className="text-xs text-white/85">
                Monta uma fila pronta para tocar na hora no YouTube
              </p>
            </div>
            {loadingQueue ? (
              <Loader2 className="h-5 w-5 shrink-0 animate-spin" />
            ) : (
              <PlaySquare className="h-5 w-5 shrink-0" />
            )}
          </button>

          {queueResult && (
            <div className="rounded-2xl border border-[#FF2E93]/45 bg-[#1F0F24] p-3 text-xs text-[#FFE2F2]">
              <p className="font-semibold">
                ✨ Fila pronta com {queueResult.matchedCount} músicas!
              </p>
              <a
                href={queueResult.queueUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="pink-gradient-btn mt-2 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold text-white"
              >
                Abrir no YouTube <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          )}

          {/* Share link via WhatsApp / Copy */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="flex items-center justify-center gap-2 rounded-2xl border border-[#FF6EC7]/40 bg-[#231230] px-3 py-3 text-sm font-bold text-[#FFF5FA] transition hover:bg-[#2E1740] active:scale-[0.98]"
            >
              <Share2 className="h-4 w-4 text-[#FF6EC7]" />
              Enviar link
            </button>
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="flex items-center justify-center gap-2 rounded-2xl border border-[#FF6EC7]/30 bg-[#1A1025] px-3 py-3 text-sm font-semibold text-[#FFC2E2] transition hover:bg-[#261736] active:scale-[0.98]"
            >
              {copiedLink ? (
                <>
                  <Check className="h-4 w-4 text-[#FF6EC7]" />
                  Copiado!
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Copiar link
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
