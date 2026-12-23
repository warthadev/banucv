// src/animations/tutorial.ts
export const slideVariants = {
  initial: { opacity: 0, x: 20 },
  animate: { 
    opacity: 1, 
    x: 0,
    transition: { duration: 0.28, ease: [0.4, 0, 0.2, 1] }
  },
  exit: { 
    opacity: 0, 
    x: -20,
    transition: { duration: 0.18 }
  }
} as const;
