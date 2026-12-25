// src/components/ui/mediavideo.tsx
import { sanitizeText } from '@lib/utils';
/* eslint-disable react-refresh/only-export-components */
import React, { useRef, useEffect, useState, useCallback } from 'react';
import { Play, Pause, Volume2, VolumeX, Maximize2, Download, ExternalLink, AlertTriangle } from 'lucide-react';
import { formatDuration, formatBytes } from '@lib/utils';
import Loading from '@ui/loading';
import { MediaVideoModal, HF_SIGNED_URL_MAX_AGE_MS } from './mediavideomodal';
import { resolveHfSignedUrl, downloadMediaWithName } from './mediavideomodalutils';
import {
  parseTelegramStreamUrl,
  prepareDirectPlayback,
  directErrorMessage,
  directBeacon,
  type DirectPlayback,
} from '@lib/telegramdirect';

const HF_SIGNED_URL_REFRESH_MS = 5 * 60 * 1000;

interface PlaybackMemory {
  time: number;
  playing: boolean;
  at: number;
}

const playbackMemory = new Map<string, PlaybackMemory>();
const PLAYBACK_MEMORY_MAX_AGE_MS = 30 * 60 * 1000;

const rememberPlayback = (url: string, time: number, playing: boolean) => {
  if (!url || !isFinite(time) || time < 0) return;
  playbackMemory.set(url, { time, playing, at: Date.now() });
};

const recallPlayback = (url: string): PlaybackMemory | null => {
  const saved = playbackMemory.get(url);
  if (!saved) return null;
  if (Date.now() - saved.at > PLAYBACK_MEMORY_MAX_AGE_MS) {
    playbackMemory.delete(url);
    return null;
  }
  return saved;
};

export type VideoMediaType = 'video';

export interface VideoMediaItem {
  id: string | number;
  type: VideoMediaType;
  url: string;
  name?: string;
  size?: number;
  duration?: number;
  width?: number;
  height?: number;
  caption?: string;
  file?: File;
}

interface MediaVideoProps {
  item: VideoMediaItem;
  autoPlay?: boolean;
  showControls?: boolean;
  showMeta?: boolean;
  showDownload?: boolean;
  onDownload?: (item: VideoMediaItem) => void | Promise<void>;
  onError?: (error: Error) => void;
  className?: string;
  token?: string;
}

type MediaErrorKind = 'codec' | 'network' | 'server' | 'notfound' | 'unknown';

interface MediaErrorDetail {
  kind: MediaErrorKind;
  status: number | null;
  mediaErrorCode: number | null;
}

const ERROR_NOTICE: Record<MediaErrorKind, { title: string; body: string }> = {
  codec: {
    title: "Video can't be displayed",
    body: "This file's video codec (e.g. HEVC/H.265, or another unsupported codec) isn't supported by your browser. Download it or watch it in another app.",
  },
  notfound: {
    title: 'Video not found on the server',
    body: 'The server could not find this file or its message, so no video was sent to your browser. This is not a codec problem. Try refreshing the file list.',
  },
  server: {
    title: 'Server failed to send this video',
    body: 'The streaming server returned an error before sending the video. This is not a codec problem. Try again in a moment.',
  },
  network: {
    title: 'Connection problem',
    body: 'The video stream could not be reached over the network. This is not a codec problem. Check your connection and try again.',
  },
  unknown: {
    title: "Video can't be played",
    body: 'Playback failed for an unknown reason. The browser console log has the technical detail.',
  },
};

const MIME_BY_EXT: Record<string, string> = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  mkv: 'video/x-matroska', ogv: 'video/ogg',
};

const guessMime = (name: string | undefined, current: string): string => {
  if (current && current !== 'application/octet-stream' && current !== 'binary/octet-stream') {
    return current;
  }
  const ext = (name?.split('.').pop() || '').toLowerCase();
  return MIME_BY_EXT[ext] || 'video/mp4';
};

// Cek status stream sebenarnya tanpa mengunduh file: HEAD dulu, kalau server
// tidak mendukung HEAD pakai Range 1 byte lalu batalkan body-nya.
const probeStreamStatus = async (url: string): Promise<number | null> => {
  if (!url || !url.startsWith('http')) return null;
  try {
    const head = await fetch(url, { method: 'HEAD' });
    if (head.status !== 405 && head.status !== 501) return head.status;
  } catch {
    // HEAD bisa gagal (CORS/jaringan) padahal stream-nya menjawab;
    // lanjut coba Range di bawah, jangan langsung menyerah.
  }
  try {
    const controller = new AbortController();
    const res = await fetch(url, {
      headers: { Range: 'bytes=0-0' },
      signal: controller.signal,
    });
    const status = res.status;
    controller.abort();
    return status;
  } catch {
    return null;
  }
};

// Penyebab asli dari status probe + bukti byte terkirim. 404/410 selalu
// notfound, tidak pernah codec. Codec hanya kalau byte benar-benar sampai
// (probe 200/206, metadata/buffer ada, atau error decode code 3) lalu gagal
// didecode; probe gagal total tanpa byte = network, bukan codec.
const resolveErrorKind = (
  status: number | null,
  mediaErrorCode: number | null,
  bytesDelivered: boolean,
): MediaErrorKind => {
  if (status === 404 || status === 410) return 'notfound';
  if (status !== null && (status >= 500 || status === 401 || status === 403)) return 'server';
  const delivered = bytesDelivered || status === 200 || status === 206;
  if ((mediaErrorCode === 3 || mediaErrorCode === 4) && delivered) return 'codec';
  if (status === null) return 'network';
  if (mediaErrorCode === 2) return 'network';
  return delivered ? 'codec' : 'unknown';
};

const hasDeliveredBytes = (videoEl: HTMLVideoElement | null): boolean => {
  if (!videoEl) return false;
  if (videoEl.readyState >= 1 || videoEl.currentTime > 0) return true;
  try {
    return videoEl.buffered.length > 0 && videoEl.buffered.end(0) > 0;
  } catch {
    return false;
  }
};

const isHfUrl = (url: string): boolean => {
  if (!url) return false;
  try {
    const parsed = new URL(url, window.location.href);
    return parsed.hostname.endsWith('huggingface.co') || parsed.hostname.endsWith('hf.co');
  } catch {
    return false;
  }
};

export const MediaVideo: React.FC<MediaVideoProps> = ({
  item,
  autoPlay = false,
  showControls = true,
  showMeta = true,
  showDownload = true,
  onDownload,
  onError,
  className = '',
  token,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [isPlaying, setIsPlaying] = useState(autoPlay);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume] = useState(0.7);
  const [isMuted, setIsMuted] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [dragValue, setDragValue] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const savedTimeRef = useRef<number>(0);
  const [videoOrientation, setVideoOrientation] = useState<'landscape' | 'portrait' | null>(null);

  const isVideo = item.type === 'video';

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('media-overlay:state', {
      detail: { source: 'mediavideo', active: true },
    }));
    return () => {
      window.dispatchEvent(new CustomEvent('media-overlay:state', {
        detail: { source: 'mediavideo', active: false },
      }));
    };
  }, [item.url, item.type]);

  const needsAuthFetch = !!token;
  const isHfSource = isHfUrl(item.url);
  const tgRef = parseTelegramStreamUrl(item.url);
  const isTelegramSource = tgRef !== null;
  const [directUrl, setDirectUrl] = useState('');
  const directFailedRef = useRef(false);
  const directPlaybackRef = useRef<DirectPlayback | null>(null);
  const releaseDirectPlayback = useCallback(() => {
    directPlaybackRef.current?.release();
    directPlaybackRef.current = null;
  }, []);
  const [mediaSrc, setMediaSrc] = useState<string>(
    needsAuthFetch || isHfSource || isTelegramSource ? '' : item.url,
  );
  
  const [srcTick, setSrcTick] = useState(0);
  const retriedRef = useRef(false);
  const resumeTimeRef = useRef(0);
  const playingIntentRef = useRef<boolean>(false);
  const autoRefreshInFlightRef = useRef<boolean>(false);
  const signedAtRef = useRef<number>(0);

  useEffect(() => {
    if (mediaSrc) signedAtRef.current = Date.now();
  }, [mediaSrc]);

  const [codecIssue, setCodecIssue] = useState(false);
  const [videoErrorKind, setVideoErrorKind] = useState<MediaErrorKind | null>(null);
  const [errorDetail, setErrorDetail] = useState<MediaErrorDetail | null>(null);
  // Kind non-codec yang sudah menetap (notfound/server/network) tidak boleh
  // ditimpa jalur dugaan codec yang selesai belakangan, supaya catatan codec
  // tidak muncul di bawah notice penyebab asli.
  const settledKindRef = useRef<MediaErrorKind | null>(null);

  const [extOpen, setExtOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    retriedRef.current = false;
    directFailedRef.current = false;
    const saved = recallPlayback(item.url);
    resumeTimeRef.current = saved && saved.time > 0.5 ? saved.time : 0;
    playingIntentRef.current = !!saved?.playing;
    autoRefreshInFlightRef.current = false;
    queueMicrotask(() => {
      // Jangan pakai src file sebelumnya: direct harus dicoba dulu,
      // fallback Render hanya setelah direct gagal/timeout.
      setMediaSrc('');
      setDirectUrl('');
      setCodecIssue(false);
      setVideoErrorKind(null);
      setErrorDetail(null);
      settledKindRef.current = null;
      setExtOpen(false);
      if (saved?.playing) setIsPlaying(true);
      if (saved && saved.time > 0.5) setCurrentTime(saved.time);
    });
  }, [item.url]);

  useEffect(() => {
    if (isTelegramSource && !directFailedRef.current) {
      return;
    }
    if (!needsAuthFetch && !isHfSource) {
      queueMicrotask(() => setMediaSrc(item.url));
      return;
    }

    let cancelled = false;
    let objectUrl = '';
    const controller = new AbortController();

    queueMicrotask(() => {
      if (cancelled) return;
      setMediaSrc('');
      setError(null);
      setIsLoading(true);
    });
    (async () => {
      try {
        if (item.type === 'video') {
          const signed = await resolveHfSignedUrl(item.url, token, controller.signal);
          if (cancelled) return;
          if (signed) {
            setMediaSrc(signed);
            return;
          }
          if (!token) {
            setMediaSrc(item.url);
            return;
          }
        }

        if (!token) {
          setMediaSrc(item.url);
          return;
        }

        const res = await fetch(item.url, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const raw = await res.blob();
        if (cancelled) return;

        const mime = guessMime(item.name, raw.type);
        const blob = raw.type === mime ? raw : new Blob([raw], { type: mime });

        objectUrl = URL.createObjectURL(blob);
        setMediaSrc(objectUrl);
      } catch (err: unknown) {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
        console.warn('[MediaVideo] fetch media gagal:', err);
        setError(`Failed to load ${item.type}`);
        setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [item.url, item.name, item.type, token, needsAuthFetch, isHfSource, srcTick, isTelegramSource]);

  useEffect(() => {
    const ref = parseTelegramStreamUrl(item.url);
    if (!isTelegramSource || !ref || directFailedRef.current) {
      return;
    }
    let cancelled = false;
    let prepared: DirectPlayback | null = null;
    prepareDirectPlayback(ref, item.size || 0, guessMime(item.name, ''), item.duration || 0)
      .then((playback) => {
        prepared = playback;
        if (cancelled) {
          playback.release();
          return;
        }
        directPlaybackRef.current = playback;
        setDirectUrl(playback.url);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.warn('[MediaVideo] direct stream gagal, fallback ke stream server', {
          reason: directErrorMessage(err),
        });
        directBeacon('fallback', false, 0, `prepare: ${directErrorMessage(err)}`);
        directFailedRef.current = true;
        setDirectUrl('');
        setMediaSrc(item.url);
        setIsLoading(true);
      });
    return () => {
      cancelled = true;
      if (prepared && directPlaybackRef.current === prepared) {
        releaseDirectPlayback();
      } else if (prepared) {
        prepared.release();
      }
    };
  }, [item.url, item.size, item.name, item.duration, isTelegramSource, srcTick, releaseDirectPlayback]);

  useEffect(() => {
    if (!directUrl) return;
    const timer = window.setTimeout(() => {
      const element = videoRef.current;
      if (element && element.readyState < 1 && element.currentTime === 0 && !directFailedRef.current) {
        directBeacon('fallback', false, 25000, 'watchdog: metadata direct tidak termuat');
        directFailedRef.current = true;
        releaseDirectPlayback();
        setDirectUrl('');
        setMediaSrc(item.url);
        setIsLoading(true);
      }
    }, directUrl.startsWith('blob:') ? 45000 : 25000);
    return () => window.clearTimeout(timer);
  }, [directUrl, item.url, releaseDirectPlayback]);

  // Jalur MediaSource: pasang sesi direct ke elemen video begitu src
  // blob terpasang. Gagal append/seek -> fallback Render dengan posisi
  // resume, alasan tercatat beacon mse-fail/fallback.
  useEffect(() => {
    const playback = directPlaybackRef.current;
    if (!directUrl || !playback || playback.kind !== 'mse' || playback.url !== directUrl) return;
    const element = videoRef.current;
    if (!element) return;
    playback.attach(element, (reason) => {
      if (directFailedRef.current) return;
      console.warn('[MediaVideo] direct MSE gagal, fallback ke stream server', { reason });
      directBeacon('fallback', false, 0, `mse: ${reason}`);
      directFailedRef.current = true;
      resumeTimeRef.current = element.currentTime > 0.5 ? element.currentTime : savedTimeRef.current;
      playingIntentRef.current = true;
      directPlaybackRef.current = null;
      setDirectUrl('');
      setCodecIssue(false);
      setVideoErrorKind(null);
      setErrorDetail(null);
      settledKindRef.current = null;
      setError(null);
      setMediaSrc(item.url);
      setIsLoading(true);
    });
  }, [directUrl, item.url]);

  const itemUrlRef = useRef(item.url);
  useEffect(() => {
    itemUrlRef.current = item.url;
  }, [item.url]);

  // Jalur dugaan codec (metadata tanpa ukuran video / nol frame terdecode)
  // tetap probe stream dulu: kalau server menjawab 404/410, penyebabnya
  // notfound, bukan codec, walau metadata sempat termuat.
  const reportDecodeFailure = useCallback((reason: string) => {
    const videoEl = videoRef.current;
    const mediaErrorCode = videoEl?.error?.code ?? null;
    const probeUrl = mediaSrc && mediaSrc.startsWith('http') ? mediaSrc : item.url;
    const forItemUrl = item.url;
    void (async () => {
      const status = await probeStreamStatus(probeUrl);
      if (itemUrlRef.current !== forItemUrl) return;
      const kind = resolveErrorKind(status, mediaErrorCode ?? 3, hasDeliveredBytes(videoEl));
      if (settledKindRef.current && settledKindRef.current !== 'codec' && kind === 'codec') return;
      if (kind !== 'codec') settledKindRef.current = kind;
      console.error('[MediaVideo] playback error', {
        source: isHfSource ? 'huggingface' : isTelegramSource ? 'telegram' : 'other',
        kind,
        reason,
        mediaErrorCode,
        streamStatus: status,
      });
      setVideoErrorKind(kind);
      setErrorDetail({ kind, status, mediaErrorCode });
      setCodecIssue(true);
      setIsPlaying(false);
      setIsLoading(false);
    })();
  }, [item.url, mediaSrc, isHfSource, isTelegramSource]);

  useEffect(() => {
    const element = videoRef.current;
    return () => {
      if (element) {
        rememberPlayback(itemUrlRef.current, element.currentTime, playingIntentRef.current || !element.paused);
        element.pause();
        element.removeAttribute('src');
        element.load();
      }
    };
  }, []);

  const refreshSigned = useCallback(async (force = false) => {
    if (!isHfSource) return;
    if (!isVideo) return;
    if (!mediaSrc || codecIssue) return;
    if (autoRefreshInFlightRef.current) return;
    if (!force && Date.now() - signedAtRef.current < HF_SIGNED_URL_MAX_AGE_MS) return;

    const element = videoRef.current;
    if (!element) return;

    autoRefreshInFlightRef.current = true;
    try {
      const savedTime = element.currentTime;
      const wasPlaying = playingIntentRef.current || !element.paused;

      const signed = await resolveHfSignedUrl(item.url, token);
      if (!signed || signed === mediaSrc) return;

      resumeTimeRef.current = savedTime;
      playingIntentRef.current = wasPlaying;
      retriedRef.current = false;
      setMediaSrc(signed);
    } catch {
      void 0;
    } finally {
      autoRefreshInFlightRef.current = false;
    }
  }, [isHfSource, item.url, token, isVideo, mediaSrc, codecIssue]);

  useEffect(() => {
    if (!isHfSource) return;
    if (!isVideo) return;
    if (!mediaSrc) return;

    const interval = setInterval(() => {
      const element = videoRef.current;
      if (document.hidden && (!element || element.paused)) return;
      void refreshSigned(false);
    }, HF_SIGNED_URL_REFRESH_MS);

    const onVisible = () => {
      if (!document.hidden) void refreshSigned(false);
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isHfSource, mediaSrc, isVideo, refreshSigned]);

  const resetControlsTimeout = useCallback(() => {
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => setControlsVisible(false), 3000);
  }, []);

  const showControlsTemporarily = useCallback(() => {
    setControlsVisible(true);
    resetControlsTimeout();
  }, [resetControlsTimeout]);

  const toggleControls = useCallback(() => {
    if (controlsVisible) {
      setControlsVisible(false);
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    } else {
      showControlsTemporarily();
    }
  }, [controlsVisible, showControlsTemporarily]);

  const handleVideoClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('.mediavideo-control-btn') || target.closest('.mediavideo-progress-slider')) return;
    if (isVideo) toggleControls();
  };

  const handleFullscreenBtn = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!document.fullscreenElement) {
      try {
        if (containerRef.current) {
          await containerRef.current.requestFullscreen();

          const vw = videoRef.current?.videoWidth || 0;
          const vh = videoRef.current?.videoHeight || 0;
          const isLandscape = vw > 0 && vh > 0 ? vw >= vh : videoOrientation === 'landscape';

          if (screen.orientation?.lock && isLandscape) {
            try {
              await screen.orientation.lock('landscape');
            } catch (lockErr) {
              console.warn('[MediaVideo] screen.orientation.lock gagal:', lockErr);
            }
          }
        }
      } catch (err) {
        console.warn('[MediaVideo] requestFullscreen gagal:', err);
      }
    } else {
      await document.exitFullscreen();
      if (screen.orientation?.unlock) screen.orientation.unlock();
    }
  }, [videoOrientation]);

  useEffect(() => {
    const resumeIfIntended = () => {
      const element = videoRef.current;
      if (!element || !playingIntentRef.current || !element.paused || element.ended) return;
      element.play().catch(() => {
        setIsPlaying(false);
      });
    };
    const handleFullscreenChange = () => {
      const isNowFullscreen = !!document.fullscreenElement;
      if (!isNowFullscreen && videoRef.current) savedTimeRef.current = videoRef.current.currentTime;
      setIsFullscreen(isNowFullscreen);
      showControlsTemporarily();
      window.setTimeout(resumeIfIntended, 150);
    };
    const handleOrientationChange = () => {
      window.setTimeout(resumeIfIntended, 300);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    window.addEventListener('orientationchange', handleOrientationChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      window.removeEventListener('orientationchange', handleOrientationChange);
    };
  }, [showControlsTemporarily]);

  const handleLoadedMetadata = useCallback(() => {
    const element = videoRef.current;
    if (element) {
      if (isVideo && videoRef.current) {
        const { videoWidth, videoHeight } = videoRef.current;
        setVideoOrientation(videoWidth >= videoHeight ? 'landscape' : 'portrait');
        if (videoWidth === 0 && videoHeight === 0 && isFinite(videoRef.current.duration)) {
          videoRef.current.pause();
          reportDecodeFailure('metadata-loaded-zero-video-size');
        }
      }
      if (isFinite(element.duration)) {
        setDuration(element.duration);
      }
      if (resumeTimeRef.current > 0) {
        try {
          element.currentTime = resumeTimeRef.current;
        } catch {
          void 0;
        }
        resumeTimeRef.current = 0;
      }
      setIsLoading(false);
      showControlsTemporarily();

      if (playingIntentRef.current) {
        element.play().catch(() => {
          setIsPlaying(false);
        });
      }
    }
  }, [isVideo, showControlsTemporarily, reportDecodeFailure]);

  const handleDurationChange = useCallback(() => {
    const element = videoRef.current;
    if (element && isFinite(element.duration)) {
      setDuration(element.duration);
    }
  }, []);

  const handlePlayPause = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    const element = videoRef.current;
    if (!element) return;
    if (isPlaying) {
      element.pause();
      playingIntentRef.current = false;
    } else {
      element.play();
      playingIntentRef.current = true;
    }
    setIsPlaying(!isPlaying);
    showControlsTemporarily();
  }, [isPlaying, showControlsTemporarily]);

  const handleSeek = useCallback((value: number) => {
    const element = videoRef.current;
    if (!element || !duration) return;
    const newTime = (value / 100) * duration;
    element.currentTime = newTime;
    setCurrentTime(newTime);
    setDragValue(value);
  }, [duration]);

  const handleProgressChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    e.stopPropagation();
    const value = parseFloat(e.target.value);
    setDragValue(value);
    handleSeek(value);
  }, [handleSeek]);

  const handleProgressMouseDown = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleProgressMouseUp = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleToggleMute = useCallback((e: React.MouseEvent) => {
    if (!isVideo) return;
    e.stopPropagation();
    if (!videoRef.current) return;
    if (isMuted) {
      videoRef.current.volume = volume;
      setIsMuted(false);
    } else {
      videoRef.current.volume = 0;
      setIsMuted(true);
    }
    showControlsTemporarily();
  }, [isMuted, volume, isVideo, showControlsTemporarily]);

  const handleDownloadBtn = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (downloading) return;
    setDownloading(true);
    try {
      if (onDownload) {
        await onDownload(item);
      } else {
        await downloadMediaWithName(item, token);
      }
    } catch (err) {
      console.error('Download failed:', err);
    } finally {
      setDownloading(false);
    }
  }, [item, onDownload, token, downloading]);

  const handleTimeUpdate = useCallback(() => {
    if (isDragging) return;
    const element = videoRef.current;
    if (element) {
      const time = element.currentTime;
      savedTimeRef.current = time;
      rememberPlayback(itemUrlRef.current, time, !element.paused);
      setCurrentTime(time);
      if (duration > 0) setDragValue((time / duration) * 100);
    }
  }, [isDragging, duration]);

  useEffect(() => {
    if (!isVideo || !isPlaying || codecIssue) return;
    const timer = setTimeout(() => {
      const v = videoRef.current;
      if (!v || v.paused || v.currentTime < 0.5) return;
      const quality = v.getVideoPlaybackQuality?.();
      const decoded = quality ? quality.totalVideoFrames : (v as HTMLVideoElement & { webkitDecodedFrameCount?: number }).webkitDecodedFrameCount;
      if (typeof decoded === 'number' && decoded === 0) {
        v.pause();
        reportDecodeFailure('zero-decoded-frames');
      }
    }, 2500);
    return () => clearTimeout(timer);
  }, [isVideo, isPlaying, codecIssue, mediaSrc, reportDecodeFailure]);

  const handleRetry = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    retriedRef.current = false;
    setCodecIssue(false);
    setVideoErrorKind(null);
    setErrorDetail(null);
      settledKindRef.current = null;
    setError(null);
    setIsLoading(true);
    playingIntentRef.current = true;
    if (isTelegramSource) {
      // Retry tetap coba direct dulu; Render hanya kalau direct gagal lagi.
      directFailedRef.current = false;
      setDirectUrl('');
      setMediaSrc('');
      setSrcTick(t => t + 1);
    } else {
      setSrcTick(t => t + 1);
    }
  }, [isTelegramSource, item.url]);

  const openExternalMenu = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    setExtOpen(true);
  }, []);

  const handleCanPlay = useCallback(() => {
    retriedRef.current = false;
    setIsLoading(false);
    showControlsTemporarily();
    const element = videoRef.current;
    if (element && resumeTimeRef.current > 0.5 && Math.abs(element.currentTime - resumeTimeRef.current) > 1) {
      try {
        element.currentTime = resumeTimeRef.current;
      } catch {
        void 0;
      }
      resumeTimeRef.current = 0;
    }
    if (element && playingIntentRef.current && element.paused && !element.ended) {
      element.play().catch(() => {
        setIsPlaying(false);
      });
    }
  }, [showControlsTemporarily]);

  const handleError = useCallback(() => {
    const videoEl = videoRef.current;
    if (directUrl && !directFailedRef.current) {
      console.warn('[MediaVideo] direct stream gagal, fallback ke stream server', {
        source: 'telegram',
        mediaErrorCode: videoEl?.error?.code ?? null,
      });
      directBeacon('fallback', false, 0, `video-error code=${videoEl?.error?.code ?? 'null'}`);
      directFailedRef.current = true;
      resumeTimeRef.current = savedTimeRef.current;
      playingIntentRef.current = true;
      releaseDirectPlayback();
      setDirectUrl('');
      setCodecIssue(false);
      setVideoErrorKind(null);
      setErrorDetail(null);
      settledKindRef.current = null;
      setError(null);
      setMediaSrc(item.url);
      setIsLoading(true);
      return;
    }

    if (!isVideo) {
      setError(`Failed to load ${item.type}`);
      onError?.(new Error(`Failed to load ${item.type}`));
      setIsLoading(false);
      return;
    }

    const mediaErrorCode = videoEl?.error?.code ?? null;
    const source = isHfSource ? 'huggingface' : isTelegramSource ? 'telegram' : 'other';
    const probeUrl = mediaSrc && mediaSrc.startsWith('http') ? mediaSrc : item.url;

    const forItemUrl = item.url;
    void (async () => {
      const status = await probeStreamStatus(probeUrl);
      if (itemUrlRef.current !== forItemUrl) return;
      const kind = resolveErrorKind(status, mediaErrorCode, hasDeliveredBytes(videoEl));
      if (settledKindRef.current && settledKindRef.current !== 'codec' && kind === 'codec') return;
      if (kind !== 'codec') settledKindRef.current = kind;

      console.error('[MediaVideo] playback error', {
        source,
        kind,
        mediaErrorCode,
        streamStatus: status,
      });

      const looksExpired =
        isHfSource &&
        signedAtRef.current > 0 &&
        Date.now() - signedAtRef.current > HF_SIGNED_URL_MAX_AGE_MS;
      const canRetrySigned =
        (token || isHfSource) && !retriedRef.current && mediaSrc.startsWith('http') &&
        (looksExpired || status === 401 || status === 403);
      if (canRetrySigned) {
        retriedRef.current = true;
        resumeTimeRef.current = savedTimeRef.current;
        playingIntentRef.current = !videoEl?.paused;
        setSrcTick(t => t + 1);
        return;
      }

      videoEl?.pause();
      setVideoErrorKind(kind);
      setErrorDetail({ kind, status, mediaErrorCode });
      setCodecIssue(true);
      setError(null);
      setIsPlaying(false);
      setIsLoading(false);
      onError?.(new Error(`Video playback failed: ${kind}${status ? ` (HTTP ${status})` : ''}`));
    })();
  }, [item.type, item.url, onError, token, isVideo, mediaSrc, isHfSource, isTelegramSource, directUrl, releaseDirectPlayback]);

  const handleVideoEnded = useCallback(() => {
    playbackMemory.delete(itemUrlRef.current);
    setIsPlaying(false);
    playingIntentRef.current = false;
    setCurrentTime(0);
    setDragValue(0);
    if (videoRef.current) videoRef.current.currentTime = 0;
    showControlsTemporarily();
  }, [showControlsTemporarily]);

  const handleVideoPause = useCallback(() => {
    setIsPlaying(false);
    const element = videoRef.current;
    if (element && !element.ended) {
      rememberPlayback(itemUrlRef.current, element.currentTime, playingIntentRef.current);
    }
  }, []);

  const handleVideoPlay = useCallback(() => {
    if (codecIssue || videoErrorKind === 'codec') {
      videoRef.current?.pause();
      return;
    }
    setIsPlaying(true);
    playingIntentRef.current = true;
  }, [codecIssue, videoErrorKind]);

  useEffect(() => {
    if (isVideo && videoRef.current) videoRef.current.volume = volume;
  }, [volume, isVideo]);

  useEffect(() => {
    if (autoPlay && isVideo) {
      const element = videoRef.current;
      playingIntentRef.current = true;
      element?.play().catch(() => {
        setIsPlaying(false);
        playingIntentRef.current = false;
        setIsLoading(false);
      });
    }
  }, [autoPlay, isVideo]);

  useEffect(() => {
    resetControlsTimeout();
    return () => { if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current); };
  }, [resetControlsTimeout]);

  const formatTime = (seconds: number) => {
    if (isNaN(seconds) || !isFinite(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  const sanitizedName = sanitizeText(item.name);
  const sanitizedCaption = sanitizeText(item.caption);
  const videoUrl = directUrl || (isTelegramSource && mediaSrc !== item.url ? '' : mediaSrc);

  return (
    <div ref={containerRef} className={`mediavideo-container ${className} ${isFullscreen ? 'is-fullscreen' : ''}`}>
      <div
        className={`mediavideo-video-wrap ${codecIssue || (error && isVideo) ? 'has-codec-issue' : ''}`}
        onClick={handleVideoClick}
      >
        <video
          ref={videoRef}
          src={videoUrl || undefined}
          className="mediavideo-video"
          playsInline
          autoPlay={autoPlay && !codecIssue}
          preload="metadata"
          disableRemotePlayback
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onDurationChange={handleDurationChange}
          onCanPlay={handleCanPlay}
          onSeeking={() => void refreshSigned(false)}
          onError={handleError}
          onEnded={handleVideoEnded}
          onPause={handleVideoPause}
          onPlay={handleVideoPlay}
        />

        {!codecIssue && !error && (
          <div className={`mediavideo-top-overlay ${controlsVisible ? 'visible' : ''}`}>
            <div className="mediavideo-top-right">
              <button className="mediavideo-control-btn mediavideo-btn-transparent" onClick={openExternalMenu} title="Watch in another app" aria-label="Watch in another app"><ExternalLink size={20} /></button>
              {showDownload && <button className="mediavideo-control-btn mediavideo-btn-transparent" onClick={handleDownloadBtn} title="Download" aria-label="Download" disabled={downloading} style={{ opacity: downloading ? 0.5 : 1 }}>{downloading ? <div className="mediavideo-download-spinner" /> : <Download size={20} />}</button>}
            </div>
          </div>
        )}

        {(codecIssue || (error && isVideo)) && (
          <div className="mediavideo-codec-notice" onClick={(e) => e.stopPropagation()}>
            <div className="mediavideo-codec-inner">
              <AlertTriangle size={32} />
              <strong>{ERROR_NOTICE[errorDetail?.kind ?? videoErrorKind ?? 'unknown'].title}</strong>
              <p>
                {ERROR_NOTICE[errorDetail?.kind ?? videoErrorKind ?? 'unknown'].body}
                {errorDetail?.status ? ` (HTTP ${errorDetail.status})` : ''}
              </p>
              <div className="mediavideo-codec-actions">
                {(errorDetail?.kind === 'server' || errorDetail?.kind === 'network' || errorDetail?.kind === 'notfound') && (
                  <button onClick={handleRetry}><Play size={16} /> Try again</button>
                )}
                {showDownload && (errorDetail?.kind === 'codec' || errorDetail?.kind === 'unknown' || !errorDetail) && (
                  <button onClick={handleDownloadBtn} disabled={downloading} style={{ opacity: downloading ? 0.5 : 1 }}>{downloading ? <div className="mediavideo-download-spinner" /> : <Download size={16} />} {downloading ? 'Downloading...' : 'Download'}</button>
                )}
                {(errorDetail?.kind === 'codec' || errorDetail?.kind === 'unknown' || !errorDetail) && (
                  <button onClick={openExternalMenu}><ExternalLink size={16} /> Watch in another app</button>
                )}
              </div>
            </div>
          </div>
        )}

        {isLoading && !codecIssue && !error && <Loading />}

        <button className={`mediavideo-center-play ${controlsVisible && !isLoading && !codecIssue && !error ? 'visible' : ''}`} onClick={handlePlayPause}>
          {isPlaying ? <Pause size={32} fill="currentColor" /> : <Play size={32} fill="currentColor" />}
        </button>

        {showControls && !error && !codecIssue && (
          <div className={`mediavideo-video-controls ${controlsVisible ? 'visible' : ''}`}>
            <input
              type="range"
              className="mediavideo-progress-slider"
              min="0"
              max="100"
              step="0.01"
              value={dragValue}
              onChange={handleProgressChange}
              onMouseDown={handleProgressMouseDown}
              onMouseUp={handleProgressMouseUp}
              onTouchStart={handleProgressMouseDown}
              onTouchEnd={handleProgressMouseUp}
              style={{ '--progress-percent': `${progressPercent}%` } as React.CSSProperties}
            />
            <div className="mediavideo-controls-row">
              <span className="mediavideo-time">{formatTime(currentTime)}</span>
              <span className="mediavideo-time-sep">/</span>
              <span className="mediavideo-time">{formatTime(duration)}</span>

              <div className="mediavideo-controls-right">
                <button className="mediavideo-control-btn mediavideo-btn-transparent" onClick={handleToggleMute}>
                  {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>
                <button className="mediavideo-control-btn mediavideo-btn-transparent" onClick={handleFullscreenBtn}>
                  <Maximize2 size={16} />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {showMeta && (item.name || item.size || item.duration) && !error && !isFullscreen && (
        <div className="mediavideo-meta">
          {item.name && <p className="mediavideo-title">{sanitizedName}</p>}
          <div className="mediavideo-info">
            {item.size && <span>{formatBytes(item.size)}</span>}
            {item.duration && <span>{formatDuration(item.duration)}</span>}
            {item.width && item.height && <span>{item.width}×{item.height}</span>}
          </div>
          {item.caption && <p className="mediavideo-caption">{sanitizedCaption}</p>}
        </div>
      )}

      <MediaVideoModal
        isOpen={extOpen}
        url={item.url}
        name={item.name}
        token={token}
        onClose={() => setExtOpen(false)}
      />
    </div>
  );
};


export { resolveHfSignedUrl,   };
;
