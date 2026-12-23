// src/components/ui/gatevisit.tsx
import React, { lazy, Suspense, useEffect } from "react";
import Loading from "@ui/loading";
import { useAudio } from "@hooks/useaudio";
import { useVisit } from "@hooks/usevisit";

const Visit = lazy(() => import("@pages/visit")); 
const Dash = lazy(() => import("@pages/dash"));

const GateVisit: React.FC = () => {
  const { setIsTutorialActive } = useAudio();
  const { hasVisited, markComplete } = useVisit();

  useEffect(() => {
    if (!hasVisited) {
      setIsTutorialActive(true);
    }

    return () => {
      setIsTutorialActive(false);
    };
  }, [hasVisited, setIsTutorialActive]);

  const handleComplete = () => {
    markComplete();
    window.dispatchEvent(new Event("visitUpdated"));
    window.dispatchEvent(new Event("localVisitUpdate"));
    setIsTutorialActive(false);
  };

  return (
    <Suspense fallback={<Loading />}>
      {hasVisited ? (
        <Dash />
      ) : (
        <Visit onComplete={handleComplete} />
      )}
    </Suspense>
  );
};

export default GateVisit;
