import type { Variants } from 'framer-motion';

export const EMBER_EASE = [0.22, 1, 0.36, 1] as const;

export const EMBER_SPRING = {
  type: 'spring',
  stiffness: 360,
  damping: 30,
  mass: 0.8,
} as const;

export const depthPageVariants: Variants = {
  initial: {
    opacity: 0,
    y: 18,
    scale: 0.985,
  },
  enter: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.42,
      ease: EMBER_EASE,
    },
  },
  exit: {
    opacity: 0,
    y: -12,
    scale: 0.99,
    transition: {
      duration: 0.24,
      ease: EMBER_EASE,
    },
  },
};

export const staggerContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.06,
      delayChildren: 0.05,
    },
  },
};

export const staggerItemVariants: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.38,
      ease: EMBER_EASE,
    },
  },
};
