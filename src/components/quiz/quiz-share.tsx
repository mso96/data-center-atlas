"use client";
import { useState } from "react";
import { Check, Link2 } from "lucide-react";

/** Copy link, X and LinkedIn share intents for a quiz result. Text only: no third-party logos or scripts. */
export function QuizShare({ url, text }: { url: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt("Copy this link", url); }
  };
  const x = `https://x.com/intent/tweet?${new URLSearchParams({ text, url })}`;
  const linkedIn = `https://www.linkedin.com/sharing/share-offsite/?${new URLSearchParams({ url })}`;
  return <div className="quiz-share" role="group" aria-label="Share your result">
    <button type="button" className="owner-share-button" onClick={copy}>{copied ? <Check size={13} aria-hidden="true" /> : <Link2 size={13} aria-hidden="true" />}{copied ? "Link copied" : "Copy link"}</button>
    <a className="owner-share-button" href={x} target="_blank" rel="noreferrer noopener">Share on X</a>
    <a className="owner-share-button" href={linkedIn} target="_blank" rel="noreferrer noopener">Share on LinkedIn</a>
    <span className="sr-only" aria-live="polite">{copied ? "Link copied" : ""}</span>
  </div>;
}
