// src/animations/home.ts
import type { Variants } from "framer-motion";

export const heroVariants: Variants = {
  initial: { opacity: 0, y: 24 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.28, ease: [0.4, 0, 0.2, 1], staggerChildren: 0.06 },
  },
};

export const gridVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.06, delayChildren: 0.12 },
  },
};

export const cardVariants: Variants = {
  hidden: { opacity: 0, y: 18 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.28, ease: [0.4, 0, 0.2, 1] },
  },
};

export const socialIconVariants: Variants = {
  hover: { scale: 1.08, transition: { duration: 0.12, ease: [0.4, 0, 0.2, 1] } },
  tap: { scale: 0.96, transition: { duration: 0.12, ease: [0.4, 0, 0.2, 1] } },
};
