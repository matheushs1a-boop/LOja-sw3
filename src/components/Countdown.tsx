"use client";

import { useEffect, useState } from "react";
import { useStore } from "@/context/StoreContext";

function formatRemaining(endMs: number): string {
  const s = Math.max(0, Math.floor((endMs - Date.now()) / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${d}d ${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}min`;
}

export function EventCountdown({ prefix = "" }: { prefix?: string }) {
  const { eventEndMs } = useStore();
  const [text, setText] = useState<string>("--");

  useEffect(() => {
    const update = () => setText(formatRemaining(eventEndMs));
    update();
    const id = setInterval(update, 30000);
    return () => clearInterval(id);
  }, [eventEndMs]);

  return (
    <>
      {prefix}
      {text}
    </>
  );
}
