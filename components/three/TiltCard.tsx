'use client';

import { useRef, useState, type ReactNode } from 'react';
import { motion, useMotionTemplate, useMotionValue, useSpring } from 'framer-motion';
import { GlassCard } from '@/components/ui/GlassCard';
import { cn } from '@/lib/utils';
import { usePerformance } from './PerformanceContext';

interface TiltCardProps {
  children: ReactNode;
  variant?: 'default' | 'elevated' | 'ember' | 'interactive';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  animatedBorder?: boolean;
  maxTilt?: number;
  className?: string;
}

export function TiltCard({
  children,
  variant = 'interactive',
  padding = 'md',
  animatedBorder = false,
  maxTilt = 8,
  className,
}: TiltCardProps) {
  const { reducedMotion } = usePerformance();
  const containerRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);

  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const glowX = useMotionValue(50);
  const glowY = useMotionValue(50);

  const rotateX = useSpring(rawRotateX, { stiffness: 260, damping: 24, mass: 0.6 });
  const rotateY = useSpring(rawRotateY, { stiffness: 260, damping: 24, mass: 0.6 });
  const sheenGradient = useMotionTemplate`radial-gradient(280px circle at ${glowX}% ${glowY}%, rgba(255, 145, 77, 0.18), transparent 68%)`;

  const updatePointer = (clientX: number, clientY: number) => {
    if (reducedMotion || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const px = (clientX - rect.left) / rect.width;
    const py = (clientY - rect.top) / rect.height;

    rawRotateY.set((px - 0.5) * 2 * maxTilt);
    rawRotateX.set(-(py - 0.5) * 2 * maxTilt);
    glowX.set(px * 100);
    glowY.set(py * 100);
  };

  const resetPointer = () => {
    setHovered(false);
    rawRotateX.set(0);
    rawRotateY.set(0);
  };

  return (
    <div style={{ perspective: '1000px' }} className={cn('relative', className)}>
      <motion.div
        ref={containerRef}
        onPointerEnter={() => setHovered(true)}
        onPointerMove={(e) => updatePointer(e.clientX, e.clientY)}
        onPointerLeave={resetPointer}
        style={
          reducedMotion
            ? undefined
            : {
                rotateX,
                rotateY,
                transformStyle: 'preserve-3d',
              }
        }
        className="relative h-full"
      >
        <GlassCard
          variant={variant}
          padding={padding}
          animatedBorder={animatedBorder}
          className="h-full overflow-hidden"
        >
          {!reducedMotion && (
            <motion.div
              aria-hidden="true"
              style={{ background: sheenGradient, opacity: hovered ? 1 : 0 }}
              className="pointer-events-none absolute inset-0 transition-opacity duration-300"
            />
          )}
          <div className="relative z-10 h-full">{children}</div>
        </GlassCard>
      </motion.div>
    </div>
  );
}
