// src/hooks/usevisit.ts
import { useSelector, useDispatch } from "react-redux";
import type { RootState } from "@store/store";
import { setHasVisited, completeVisit } from "@store/visitslice";
import { useEffect } from "react";

export const useVisit = () => {
  const dispatch = useDispatch();
  const hasVisited = useSelector((state: RootState) => state.visit.hasVisited);

  useEffect(() => {
    const syncVisit = () => {
      const stored = localStorage.getItem("hasVisitedBefore") === "true";
      if (stored !== hasVisited) {
        dispatch(setHasVisited(stored));
      }
    };
    
    window.addEventListener("storage", syncVisit);
    window.addEventListener("localVisitUpdate", syncVisit);
    
    return () => {
      window.removeEventListener("storage", syncVisit);
      window.removeEventListener("localVisitUpdate", syncVisit);
    };
  }, [dispatch, hasVisited]);

  const markComplete = () => {
    dispatch(completeVisit());
  };

  return { hasVisited, markComplete };
};
