'use client';

import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { usePerformance } from '@/components/three';
import { triggerHaptic } from '@/lib/haptics';

const SPARK_ANGLES = Array.from({ length: 18 }, (_, i) => ({
  angleDeg: (i / 18) * 360,
  distance: 58 + (i % 3) * 24,
  size: i % 2 === 0 ? 7 : 5,
  color: i % 3 === 0 ? '#FFB347' : i % 3 === 1 ? '#FF6A1A' : '#E5231B',
  delay: (i % 4) * 0.03,
}));

export function EmberParticleBurst() {
  const { reducedMotion } = usePerformance();

  useEffect(() => {
    if (!reducedMotion) {
      triggerHaptic('celebrate');
    }
  }, [reducedMotion]);

  if (reducedMotion) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
    >
      {/* Expanding flame shock ring */}
      <motion.div
        initial={{ scale: 0.4, opacity: 0.9 }}
        animate={{ scale: 2.6, opacity: 0 }}
        transition={{ duration: 0.9, ease: 'easeOut' }}
        className="absolute h-28 w-28 rounded-full border-2 border-[#FFB347]"
      />

      {SPARK_ANGLES.map((spark, index) => {
        const rad = (spark.angleDeg * Math.PI) / 180;
        const tx = Math.cos(rad) * spark.distance;
        const ty = Math.sin(rad) * spark.distance;

        return (
          <motion.span
            key={index}
            initial={{ x: 0, y: 0, scale: 1.2, opacity: 1 }}
            animate={{ x: tx, y: ty, scale: 0.1, opacity: 0 }}
            transition={{ duration: 0.85, delay: spark.delay, ease: [0.16, 1, 0.3, 1] }}
            style={{
              width: spark.size,
              height: spark.size,
              backgroundColor: spark.color,
              boxShadow: `0 0 12px ${spark.color}`,
            }}
            className="absolute rounded-full"
          />
        );
      })}
    </div>
  );
}
