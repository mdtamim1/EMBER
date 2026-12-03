'use client';

import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { depthPageVariants } from '@/lib/motion';
import { cn } from '@/lib/utils';

interface PageTransitionProps {
  children: ReactNode;
  className?: string;
}

export function PageTransition({ children, className }: PageTransitionProps) {
  return (
    <motion.div
      variants={depthPageVariants}
      initial="initial"
      animate="enter"
      exit="exit"
      className={cn('w-full', className)}
    >
      {children}
    </motion.div>
  );
}
