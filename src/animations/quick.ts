// src/animations/quick.ts
import type { Variants } from "framer-motion";

export const quickMenuVariants: Variants = {
  initial: { opacity: 0, y: 10, scale: 0.95 },
  animate: { 
    opacity: 1, 
    y: 0, 
    scale: 1,
    transition: { 
      duration: 0.18, 
      ease: [0.4, 0, 0.2, 1] 
    }
  },
  exit: { 
    opacity: 0, 
    y: 10, 
    scale: 0.95,
    transition: { 
      duration: 0.18, 
      ease: [0.4, 0, 0.2, 1] 
    }
  }
};

export const quickToggleVariants: Variants = {
  idle: { 
    scale: 1,
    rotate: 0,
    backgroundColor: "var(--global-color-background-alpha)",
    color: "var(--global-color-text)"
  },
  tap: { 
    scale: 0.95,
    transition: { 
      duration: 0.12
    }
  },
  open: { 
    rotate: 90,
    backgroundColor: "var(--global-color-accent)",
    color: "#ffffff",
    transition: { 
      duration: 0.18,
      ease: [0.4, 0, 0.2, 1]
    }
  }
};

export const quickItemVariants: Variants = {
  hidden: { opacity: 0, x: -5 },
  visible: (custom: number) => ({
    opacity: 1,
    x: 0,
    transition: {
      delay: custom * 0.01,
      duration: 0.12,
      ease: [0.4, 0, 0.2, 1]
    }
  }),
  exit: {
    opacity: 0,
    x: 5,
    transition: {
      duration: 0.12,
      ease: [0.4, 0, 0.2, 1]
    }
  }
};


export const quickOverlayVariants: Variants = {
  initial: { opacity: 0 },
  animate: { 
    opacity: 1,
    transition: { duration: 0.12 }
  },
  exit: { 
    opacity: 0,
    transition: { duration: 0.12 }
  }
};
