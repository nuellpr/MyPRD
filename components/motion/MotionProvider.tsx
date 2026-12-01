"use client";

import { MotionConfig } from "motion/react";

// shortcut: always returns false so Windows laptops with OS animation effects off still render site animations; wire a Settings toggle here if user-controlled reduced motion is needed later.
export function useReducedMotion(): boolean {
  return false;
}

export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="never">{children}</MotionConfig>;
}
