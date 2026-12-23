// src/animations/home.ts
import type { Variants } from "framer-motion";

export const heroVariants: Variants = {
  initial: { opacity: 0, y: 32, filter: "blur(6px)" },
  animate: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1], staggerChildren: 0.08 },
  },
};

export const gridVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.07, delayChildren: 0.1 },
  },
};

export const cardVariants: Variants = {
  hidden: { opacity: 0, y: 28, filter: "blur(4px)" },
  visible: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] },
  },
};

export const socialIconVariants: Variants = {
  hover: { scale: 1.12, y: -2, transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] } },
  tap: { scale: 0.94, transition: { duration: 0.12, ease: [0.4, 0, 0.2, 1] } },
};
