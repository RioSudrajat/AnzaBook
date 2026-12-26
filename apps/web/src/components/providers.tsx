import { MotionConfig } from "motion/react";
import { LenisGsapProvider } from "@/components/motion/lenis-gsap-provider";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <LenisGsapProvider>{children}</LenisGsapProvider>
    </MotionConfig>
  );
}
