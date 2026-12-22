"use client";

import { useEffect, useState } from "react";

/** A switchboard operator at work: your app's cord jumps to the next free provider when one is busy. */
export default function PatchPanel({ names }: { names: string[] }) {
  const [live, setLive] = useState(0);
  const [busy, setBusy] = useState<number | null>(null);
  const [calls, setCalls] = useState(1284);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let tick = 0;
    const id = window.setInterval(() => {
      tick++;
      setCalls((c) => c + 1 + (tick % 3));
      if (tick % 4 === 0) {
        // the live provider fills up: lamp goes amber, the cord moves on
        const was = Math.floor(tick / 4 - 1) % names.length;
        setBusy(was);
        setLive((was + 1) % names.length);
      }
      if (tick % 4 === 2) setBusy(null);
    }, 900);
    return () => window.clearInterval(id);
  }, [names.length]);

  const step = 100 / names.length;
  const x = (i: number) => step * i + step / 2;

  return (
    <div className="pp" aria-label="Illustration: an app's calls patched through to whichever free AI provider has room">
      <div className="pp-head">
        <span>exchange · how it routes</span>
        <span className="mono">demo · {calls.toLocaleString("en-IN")} calls</span>
      </div>
      <div className="pp-row">
        {names.map((n, i) => (
          <div key={n} className="pp-jack">
            <i className={`lamp ${i === live ? "green" : i === busy ? "amber" : ""}`} />
            <b className={i === live ? "on" : ""} />
            <small>{n}</small>
          </div>
        ))}
      </div>
      <svg className="pp-cord" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
        <path d={`M ${x(live)} 0 C ${x(live)} 30, 50 14, 50 40`} />
      </svg>
      <div className="pp-app">
        <b />
        <span>your app</span>
      </div>
      <p className="pp-note mono">
        {busy !== null ? `${names[busy]} is full · re-patched to ${names[live]}` : `patched to ${names[live]}`}
      </p>
    </div>
  );
}
