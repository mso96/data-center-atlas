"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Link2, Share2 } from "lucide-react";

/** Share menu for the ownership tree: copy link, X and LinkedIn share intents. Text only, no third-party logos or scripts. */
export function OwnerTreeShare({ url, text }: { url: string; text: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt("Copy this link", url); }
  };
  const x = `https://x.com/intent/tweet?${new URLSearchParams({ text, url })}`;
  const linkedIn = `https://www.linkedin.com/sharing/share-offsite/?${new URLSearchParams({ url })}`;
  return <div className="owner-share" ref={root}>
    <button type="button" className="owner-share-button" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(value => !value)}><Share2 size={13} aria-hidden="true" />Share</button>
    {open && <div className="owner-share-menu">
      <button type="button" onClick={copy}>{copied ? <Check size={13} aria-hidden="true" /> : <Link2 size={13} aria-hidden="true" />}{copied ? "Link copied" : "Copy link"}</button>
      <a href={x} target="_blank" rel="noreferrer noopener">Share on X</a>
      <a href={linkedIn} target="_blank" rel="noreferrer noopener">Share on LinkedIn</a>
    </div>}
    <span className="sr-only" aria-live="polite">{copied ? "Link copied" : ""}</span>
  </div>;
}
