"use client";
import { useEffect } from "react";

/** Runs fn now and every `ms`, but only while the tab is visible (no background work or memory churn). */
export function useVisibleInterval(fn: () => void, ms: number) {
  useEffect(() => {
    let t: ReturnType<typeof setInterval> | undefined;
    const start = () => { if (!t) t = setInterval(fn, ms); };
    const stop = () => { if (t) { clearInterval(t); t = undefined; } };
    const onVis = () => { if (document.hidden) stop(); else { fn(); start(); } };
    fn();
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVis);
    return () => { stop(); document.removeEventListener("visibilitychange", onVis); };
  }, [fn, ms]);
}
