"use client";

import { useState, useRef, useEffect } from "react";
import { Play, Pause, Mic, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface VoiceMessageProps {
  audioSrc: string;
  isOwn?: boolean;
  /** Render on a transparent background (no brand bubble). */
  transparent?: boolean;
  duration?: number;
}

export default function VoiceMessage({ audioSrc, isOwn = false, transparent = false, duration: propDuration }: VoiceMessageProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  // Known from the sender for new notes; older ones are measured below.
  const [duration, setDuration] = useState(propDuration || 0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [speed, setSpeed] = useState(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [bars] = useState(() => Array.from({ length: 28 }, () => Math.random() * 0.7 + 0.3));
  // A new recording starts loading again; reset while rendering rather than in
  // the effect, so the old error never flashes for the new one.
  const [loadedSrc, setLoadedSrc] = useState(audioSrc);
  if (loadedSrc !== audioSrc) {
    setLoadedSrc(audioSrc);
    setLoadError(false);
    setLoading(true);
  }

  useEffect(() => {
    if (!audioSrc) return;

    const audio = new Audio();
    audio.preload = "auto";
    // Add crossorigin for Cloudinary URLs so duration can be read
    if (audioSrc.includes("cloudinary.com")) {
      audio.crossOrigin = "anonymous";
    }
    audio.src = audioSrc;
    audioRef.current = audio;

    // A phone's recording doesn't store its own length, so it reads as endless.
    // Jumping far past the end makes the browser find the real end.
    let measuring = false;
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    const measured = () => {
      if (!measuring) return;
      measuring = false;
      clearTimeout(giveUp);
      audio.currentTime = 0;
      setLoading(false);
    };

    const onLoadedData = () => {
      if (measuring) return;
      const d = audio.duration;
      if (Number.isFinite(d) && d > 0) setDuration(d);
      else if (!propDuration) {
        measuring = true;
        // Playing matters more than the number: stop trying after a moment.
        giveUp = setTimeout(measured, 4000);
        audio.currentTime = 1e7;
        return;
      }
      setLoading(false);
    };

    const onDurationChange = () => {
      const d = audio.duration;
      if (Number.isFinite(d) && d > 0) {
        setDuration(d);
        measured();
      }
    };

    const onTimeUpdate = () => {
      if (measuring) return;
      setCurrentTime(audio.currentTime);
    };

    const onEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };

    const onError = () => {
      setLoading(false);
      setLoadError(true);
    };

    // Also try to get duration after play starts (some browsers need this)
    const onPlay = () => {
      const d = audio.duration;
      if (Number.isFinite(d) && d > 0) {
        setDuration(d);
      }
    };

    audio.addEventListener("loadeddata", onLoadedData);
    audio.addEventListener("durationchange", onDurationChange);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);
    audio.addEventListener("play", onPlay);

    return () => {
      clearTimeout(giveUp);
      audio.pause();
      audio.removeEventListener("loadeddata", onLoadedData);
      audio.removeEventListener("durationchange", onDurationChange);
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
      audio.removeEventListener("play", onPlay);
      audio.src = "";
    };
  }, [audioSrc, propDuration]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || loadError) return;

    if (isPlaying) {
      audio.pause();
    } else {
      audio.playbackRate = speed;
      audio.play().catch(() => setLoadError(true));
    }
    setIsPlaying(!isPlaying);
  };

  const cycleSpeed = () => {
    const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const formatTime = (seconds: number) => {
    if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const safeCurrent = Number.isFinite(currentTime) ? Math.min(currentTime, safeDuration) : 0;
  const started = isPlaying || safeCurrent > 0;
  // Never "0:00" for a note under a second long.
  const lengthText = safeDuration > 0 ? formatTime(Math.max(1, Math.round(safeDuration))) : "";
  const progress = safeDuration > 0 ? (safeCurrent / safeDuration) * 100 : 0;

  if (loadError) {
    return (
      <div className="flex items-center gap-2 min-w-[160px] text-destructive text-xs">
        <Mic className="h-3 w-3 shrink-0" />
        <span>Failed to load voice message</span>
      </div>
    );
  }

  return (
    <div className={cn("flex items-center gap-2 min-w-[200px] rounded-2xl px-3 py-2 text-white", transparent && "border-2 border-white")}>
      <Button
        variant="ghost"
        size="icon"
        className={cn(
          "h-8 w-8 rounded-full shrink-0",
          isOwn
            ? transparent
              ? "text-foreground hover:text-foreground/80"
              : "text-white hover:text-white/90"
            : "text-muted-foreground hover:text-muted-foreground/80"
        )}
        onClick={togglePlay}
        disabled={loading}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : isPlaying ? (
          <Pause className="h-4 w-4" />
        ) : (
          <Play className="h-4 w-4 ml-0.5" />
        )}
      </Button>

      <div className="flex-1 min-w-0">
        {/* Waveform bars */}
        <div className="flex items-end gap-[2px] h-6 mb-1">
          {bars.map((height, i) => {
            const barProgress = (i / bars.length) * 100;
            const isActive = barProgress <= progress;
            const ownActive = isActive && isOwn;
            const ownInactive = !isActive && isOwn;
            return (
              <div
                key={i}
                className={cn(
                  "flex-1 rounded-full transition-all duration-150",
                  isActive
                    ? transparent
                      ? "bg-black"
                      : ownActive
                        ? "bg-white/80"
                        : "bg-primary"
                    : transparent
                      ? "bg-black/30"
                      : ownInactive
                        ? "bg-white/40"
                        : "bg-muted-foreground/30"
                )}
                style={{
                  height: `${height * 100}%`,
                  minHeight: "3px",
                }}
              />
            );
          })}
        </div>

        {/* Time */}
        <div className={cn(
          "flex items-center justify-between text-xs",
          isOwn
            ? transparent
              ? "text-foreground"
              : "text-white"
            : "text-muted-foreground"
        )}>
          {/* Before it plays: how long it is. While it plays: where it is, and the length. */}
          <span>{started ? formatTime(safeCurrent) : lengthText}</span>
          <span>{started ? lengthText : ""}</span>
        </div>
      </div>

      <button
        type="button"
        onClick={cycleSpeed}
        className={cn(
          "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
          isOwn
            ? transparent
              ? "text-foreground"
              : "text-white"
            : "text-muted-foreground"
        )}
      >
        {speed}×
      </button>
    </div>
  );
}
