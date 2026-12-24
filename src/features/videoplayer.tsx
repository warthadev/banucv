// src/features/videoplayer.tsx
import React, { useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import { Play, Captions, X, AlertTriangle } from "lucide-react";
import { getActiveBase } from "@lib/api";

const STORAGE_URL = "videoplayer:last-url";
const STORAGE_REFERER = "videoplayer:last-referer";

const srtToVtt = (text: string): string => {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const body = normalized.replace(
    /(\d{2}:\d{2}:\d{2}),(\d{3})/g,
    "$1.$2",
  );
  return `WEBVTT\n\n${body.trim()}\n`;
};

const VideoPlayer: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const subtitleUrlRef = useRef<string | null>(null);

  const [url, setUrl] = useState(
    () => localStorage.getItem(STORAGE_URL) || "",
  );
  const [referer, setReferer] = useState(
    () => localStorage.getItem(STORAGE_REFERER) || "https://missav.ws/",
  );
  const [playingUrl, setPlayingUrl] = useState("");
  const [subtitleName, setSubtitleName] = useState("");
  const [subtitleUrl, setSubtitleUrl] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    return () => {
      hlsRef.current?.destroy();
      if (subtitleUrlRef.current) {
        URL.revokeObjectURL(subtitleUrlRef.current);
      }
    };
  }, []);

  const buildProxyUrl = (target: string): string => {
    const base = getActiveBase().replace(/\/+$/, "");
    const params = new URLSearchParams({ url: target });
    if (referer.trim()) params.set("referer", referer.trim());
    return `${base}/proxy/hls?${params.toString()}`;
  };

  const startPlayback = () => {
    const target = url.trim();
    const video = videoRef.current;
    if (!target || !video) return;

    localStorage.setItem(STORAGE_URL, target);
    localStorage.setItem(STORAGE_REFERER, referer.trim());
    setError("");
    setPlayingUrl(target);

    hlsRef.current?.destroy();
    hlsRef.current = null;

    const isHls = /\.m3u8?($|\?)/i.test(target);
    const source = buildProxyUrl(target);

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true });
      hlsRef.current = hls;
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          setError(
            "Stream gagal dimuat. Link mungkin kedaluwarsa atau server sumber menolak proxy.",
          );
        }
      });
      hls.loadSource(source);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => undefined);
      });
      return;
    }

    video.src = source;
    video.play().catch(() => undefined);
  };

  const handleSubtitleFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      const isVtt = file.name.toLowerCase().endsWith(".vtt");
      const content = isVtt ? text : srtToVtt(text);
      if (subtitleUrlRef.current) {
        URL.revokeObjectURL(subtitleUrlRef.current);
      }
      const objectUrl = URL.createObjectURL(
        new Blob([content], { type: "text/vtt" }),
      );
      subtitleUrlRef.current = objectUrl;
      setSubtitleUrl(objectUrl);
      setSubtitleName(file.name);
      setError("");
    } catch {
      setError("File subtitle gagal dibaca.");
    }
  };

  const removeSubtitle = () => {
    if (subtitleUrlRef.current) {
      URL.revokeObjectURL(subtitleUrlRef.current);
      subtitleUrlRef.current = null;
    }
    setSubtitleUrl("");
    setSubtitleName("");
  };

  return (
    <main className="videoplayer-page">
      <div className="videoplayer-wrap">
        <h1 className="videoplayer-title">Video Player</h1>

        <div className="videoplayer-stage">
          <video
            ref={videoRef}
            className="videoplayer-video"
            controls
            playsInline
            crossOrigin="anonymous"
            onError={() => {
              if (playingUrl) {
                setError(
                  "Video gagal dimuat. Link mungkin kedaluwarsa atau server sumber menolak proxy.",
                );
              }
            }}
          >
            {subtitleUrl && (
              <track
                key={subtitleUrl}
                kind="subtitles"
                src={subtitleUrl}
                srcLang="id"
                label="Indonesia"
                default
              />
            )}
          </video>
          {!playingUrl && (
            <div className="videoplayer-empty">
              <Play size={32} strokeWidth={1.8} />
              <p>Tempel link video, lalu tekan Putar.</p>
            </div>
          )}
        </div>

        {error && (
          <p className="videoplayer-error">
            <AlertTriangle size={16} strokeWidth={2} />
            {error}
          </p>
        )}

        <div className="videoplayer-form">
          <label className="videoplayer-field">
            <span>Link video</span>
            <input
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") startPlayback();
              }}
              placeholder="https://.../video.m3u8"
              autoComplete="off"
              spellCheck={false}
            />
          </label>

          <label className="videoplayer-field">
            <span>Referer</span>
            <input
              type="url"
              value={referer}
              onChange={(event) => setReferer(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") startPlayback();
              }}
              placeholder="https://missav.ws/"
              autoComplete="off"
              spellCheck={false}
            />
          </label>

          <div className="videoplayer-actions">
            <button
              type="button"
              className="videoplayer-play"
              onClick={startPlayback}
              disabled={!url.trim()}
            >
              <Play size={16} strokeWidth={2.2} />
              Putar
            </button>

            <label className="videoplayer-subtitle-btn">
              <Captions size={16} strokeWidth={2} />
              Tambah SRT
              <input
                type="file"
                accept=".srt,.vtt"
                onChange={handleSubtitleFile}
                hidden
              />
            </label>

            {subtitleName && (
              <span className="videoplayer-subtitle-name">
                {subtitleName}
                <button
                  type="button"
                  onClick={removeSubtitle}
                  aria-label="Hapus subtitle"
                >
                  <X size={14} strokeWidth={2.2} />
                </button>
              </span>
            )}
          </div>
        </div>
      </div>
    </main>
  );
};

export default VideoPlayer;
