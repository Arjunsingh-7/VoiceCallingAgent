"use client";

import { LazyMotion, MotionConfig, domAnimation, m } from "motion/react";

/** Gentle fade-up on load (Motion, lazy-loaded features; respects "reduce motion"). */
export function Reveal({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <m.div className={className} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] }}>
          {children}
        </m.div>
      </MotionConfig>
    </LazyMotion>
  );
}
