"use client";

import { useEffect, useState } from "react";
import { Share, X } from "lucide-react";

const DISMISS_KEY = "soundmatch_ios_tip_dismissed";

export function InstallPwaBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (localStorage.getItem(DISMISS_KEY) === "1") return;

    const ua = window.navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      ("standalone" in window.navigator &&
        (window.navigator as Navigator & { standalone?: boolean }).standalone === true);

    if (isIos && !isStandalone) {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  return (
    <div className="glass-card mb-4 flex items-center justify-between gap-2.5 rounded-2xl border-[#FF6EC7]/35 px-3.5 py-2.5 text-xs text-[#FFE5F3]">
      <div className="flex items-center gap-2">
        <Share className="h-4 w-4 shrink-0 text-[#FF6EC7]" />
        <span>
          No iPhone: toque em <strong>Compartilhar</strong> e depois em{" "}
          <strong>Adicionar à Tela de Início</strong> ♡
        </span>
      </div>
      <button
        type="button"
        onClick={() => {
          localStorage.setItem(DISMISS_KEY, "1");
          setVisible(false);
        }}
        aria-label="Fechar dica de instalação"
        className="rounded-full p-1 text-[#C9A9BE] hover:bg-white/10 hover:text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
