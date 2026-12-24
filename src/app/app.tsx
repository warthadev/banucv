// src/app/app.tsx
import React, { Suspense, lazy, useState, useEffect, useCallback } from "react";
import { BrowserRouter as Router, Routes, Route, useLocation } from "react-router-dom";
import ThemeProvider from "@ui/themeprovider";
import Loading from "@ui/loading";
import Navbar from "@pages/navbar";
import GateAuth from "@ui/gateauth";
import GateVisit from "@ui/gatevisit";
import PlayerFloatMusic from "@ui/playerfloatmusic.tsx";
import Quick from "@ui/quick";
import AudioPlayer from "@ui/audioplayer";
import MediaAudio, { type PlaylistTrack } from "@ui/mediaaudio";
import { useAudio } from "@hooks/useaudio";
import CollectPhoto from "@features/collectphoto";
import CloudView from "@features/cloudview";

const Home = lazy(() => import("@pages/home"));
const Login = lazy(() => import("@pages/login"));
const Setting = lazy(() => import("@pages/setting"));
const AICheck = lazy(() => import("@features/apiaichecking"));
const AIAgent = lazy(() => import("@features/aiagent"));
const Download = lazy(() => import("@features/downloader"));
const GithubEditor = lazy(() => import("@features/githubeditor"));
const Barcode = lazy(() => import("@features/barcode"));
const Dash = lazy(() => import("@pages/dash"));
const VideoPlayer = lazy(() => import("@features/videoplayer"));

const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname]);

  return null;
};

const AppContent: React.FC = () => {
  const location = useLocation();
  const [hasVisited, setHasVisited] = useState(() => localStorage.getItem("hasVisitedBefore") === "true");
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [playlistTracks, setPlaylistTracks] = useState<PlaylistTrack[]>([]);
  const [playlistStartIndex, setPlaylistStartIndex] = useState(0);
  const { isPlaying, pauseBackgroundMusic, resumeBackgroundMusic } = useAudio();

  useEffect(() => {
    const handleStorageChange = () => {
      const status = localStorage.getItem("hasVisitedBefore") === "true";
      setHasVisited(status);
    };

    window.addEventListener("storage", handleStorageChange);
    window.addEventListener("visitUpdated", handleStorageChange);

    return () => {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("visitUpdated", handleStorageChange);
    };
  }, []);

  useEffect(() => {
    const handleOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ tracks?: PlaylistTrack[]; initialIndex?: number }>).detail;
      if (!detail?.tracks?.length || location.pathname === "/setting") return;
      pauseBackgroundMusic();
      setPlaylistTracks(detail.tracks);
      setPlaylistStartIndex(detail.initialIndex || 0);
      setPlaylistOpen(true);
    };

    window.addEventListener("playlist:open", handleOpen);
    return () => window.removeEventListener("playlist:open", handleOpen);
  }, [location.pathname, pauseBackgroundMusic]);

  const closePlaylist = useCallback(() => {
    setPlaylistOpen(false);
    setPlaylistTracks([]);
    setPlaylistStartIndex(0);
    resumeBackgroundMusic();
  }, [resumeBackgroundMusic]);

  const isDashboard = location.pathname === "/dashboard" || location.pathname === "/ai-check" || location.pathname === "/cloudview";
  const isLoginPage = location.pathname === "/login";
  const isSettingPage = location.pathname === "/setting";

  useEffect(() => {
    if (!playlistOpen || !isPlaying) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) closePlaylist();
    });
    return () => {
      cancelled = true;
    };
  }, [isSettingPage, playlistOpen, isPlaying, closePlaylist]);
  
  const hideGlobalUI = isLoginPage || (isDashboard && !hasVisited);
  const hideFloatingMusic = isSettingPage || location.pathname === "/" || location.pathname === "/ai-check" || location.pathname === "/cloudview";

  return (
    <ThemeProvider>
      <ScrollToTop />

      {!hideGlobalUI && location.pathname !== "/" && <Navbar />}
      {!hideGlobalUI && <Quick />}
      
      {!hideGlobalUI && !hideFloatingMusic && !playlistOpen && <PlayerFloatMusic />}

      <MediaAudio
        isOpen={playlistOpen}
        showUI={!isSettingPage}
        tracks={playlistTracks}
        initialIndex={playlistStartIndex}
        onClose={closePlaylist}
      />

      <AudioPlayer />

      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          
          <Route path="/ai-check" element={<GateAuth><AICheck /></GateAuth>} />
          <Route path="/ai-agent" element={<GateAuth><AIAgent /></GateAuth>} />
          <Route path="/downloader" element={<GateAuth><Download /></GateAuth>} />
          <Route path="/setting" element={<GateAuth><Setting /></GateAuth>} />
          <Route path="/github-editor" element={<GateAuth><GithubEditor /></GateAuth>} />
          <Route path="/barcode" element={<GateAuth><Barcode /></GateAuth>} />
          <Route path="/loading" element={<GateAuth><Loading /></GateAuth>} />
          <Route path="/collect-photo" element={<GateAuth><CollectPhoto /></GateAuth>} />
          <Route path="/cloudview" element={<GateAuth><CloudView /></GateAuth>} />
          <Route path="/video-player" element={<GateAuth><VideoPlayer /></GateAuth>} />
          
          <Route path="/donation" element={<GateAuth><Dash mode="support" /></GateAuth>} />
          <Route
            path="/dashboard"
            element={
              <GateAuth>
                <GateVisit />
              </GateAuth>
            }
          />
        </Routes>
      </Suspense>
    </ThemeProvider>
  );
};

const App: React.FC = () => {
  return (
    <Router>
      <AppContent />
    </Router>
  );
};

export default App;
