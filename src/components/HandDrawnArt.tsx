import React, { useRef } from 'react';
import { motion, useScroll, useSpring, useTransform } from 'motion/react';

/**
 * Top hair-thin scroll progress ribbon that gently tracks reading depth.
 */
export function ScrollProgressThread() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 160,
    damping: 26,
    restDelta: 0.001,
  });

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX, transformOrigin: '0% 50%' }}
      className="fixed top-0 left-0 right-0 h-[3px] z-50 bg-gradient-to-r from-[#8B6D62] via-[#D698A4] to-[#7BA7C2] pointer-events-none"
    />
  );
}

/**
 * Multi-stroke hand-drawn fountain-pen underline with expressive double curve & ink dot flourishes.
 */
export function HandDrawnHeadlineUnderline({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 320 26"
      fill="none"
      aria-hidden="true"
      className={`w-full h-5 overflow-visible pointer-events-none ${className}`}
    >
      {/* Primary organic ink stroke */}
      <motion.path
        d="M4 16 C 48 6, 108 21, 166 12 C 218 4, 272 17, 314 10"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        initial={{ pathLength: 0, opacity: 0 }}
        whileInView={{ pathLength: 1, opacity: 1 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
      />
      {/* Secondary delicate echo stroke (gives authentic hand-sketched character) */}
      <motion.path
        d="M18 22 C 74 15, 138 24, 204 17 C 244 13, 282 20, 304 16"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeDasharray="1 0"
        opacity={0.62}
        initial={{ pathLength: 0, opacity: 0 }}
        whileInView={{ pathLength: 1, opacity: 0.62 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 1.05, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
      />
      {/* Tiny ink-pen accent flicks */}
      <motion.path
        d="M311 4 L317 7 M306 20 C310 19 314 21 317 20"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        initial={{ pathLength: 0, opacity: 0 }}
        whileInView={{ pathLength: 1, opacity: 0.75 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 0.45, delay: 0.85 }}
      />
    </svg>
  );
}

/**
 * Scroll-linked intricate hand-drawn botanical garland & looping thread divider.
 * Actively draws its tangled vine, leaves, and tiny hand-sketched petals as you scroll past it.
 */
export function ScrollBotanicalDivider({ className = '' }: { className?: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start 92%', 'end 42%'],
  });
  const smoothProgress = useSpring(scrollYProgress, { stiffness: 110, damping: 24 });
  const leafOpacity = useTransform(smoothProgress, [0.25, 0.7], [0, 1]);

  return (
    <div ref={containerRef} aria-hidden="true" className={`w-full max-w-6xl mx-auto px-6 py-2 ${className}`}>
      <svg
        viewBox="0 0 1120 72"
        fill="none"
        className="w-full h-14 text-[#A48377] dark:text-[#C4A295] overflow-visible"
      >
        {/* Main sweeping hand-drawn ribbon thread with organic loop in the center */}
        <motion.path
          d="M12 42 C 94 20, 178 60, 268 38 C 352 18, 430 56, 512 36 C 542 28, 566 14, 578 28 C 590 42, 562 56, 546 44 C 530 32, 558 18, 608 34 C 690 58, 774 16, 862 40 C 948 62, 1030 22, 1108 38"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ pathLength: smoothProgress }}
        />

        {/* Delicate companion dashed stitch line */}
        <motion.path
          d="M28 48 C 122 28, 206 64, 294 44 C 378 26, 444 58, 520 42 M618 40 C 708 62, 788 22, 876 46 C 958 66, 1032 28, 1094 43"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeLinecap="round"
          strokeDasharray="5 7"
          opacity={0.45}
          style={{ pathLength: smoothProgress }}
        />

        {/* Hand-sketched botanical leaves & daisy buds along the vine */}
        <motion.g style={{ opacity: leafOpacity }} stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
          {/* Left botanical sprig */}
          <path d="M188 46 C 180 30, 196 20, 204 34 C 198 42, 192 45, 188 46 Z" />
          <path d="M214 48 C 228 44, 236 56, 222 62 C 216 58, 214 52, 214 48 Z" />
          <path d="M168 38 C 156 26, 166 15, 176 26" />

          {/* Center-left tiny hand-drawn star & petals */}
          <path d="M394 34 L 394 20 M387 27 L 401 27 M389 22 L 399 32 M399 22 L 389 32" strokeWidth="1.2" />
          <circle cx="426" cy="48" r="2.2" fill="currentColor" />

          {/* Center botanical bud above loop */}
          <path d="M562 20 C 556 8, 568 4, 572 16" />
          <path d="M572 16 C 580 5, 590 12, 578 22" />
          <circle cx="570" cy="18" r="2.4" fill="currentColor" />

          {/* Center-right sprig */}
          <path d="M726 38 C 718 22, 734 14, 742 28 C 736 35, 730 37, 726 38 Z" />
          <path d="M752 44 C 764 42, 772 54, 758 60 C 752 55, 751 49, 752 44 Z" />

          {/* Right hand-drawn sparkle & leaves */}
          <path d="M926 38 C 918 24, 932 14, 942 28 C 936 35, 930 37, 926 38 Z" />
          <path d="M962 46 L 962 34 M956 40 L 968 40" strokeWidth="1.25" />
          <circle cx="898" cy="48" r="2" fill="currentColor" />
        </motion.g>
      </svg>
    </div>
  );
}

/**
 * Looping hand-drawn sketchbook arrow that connects horizontal story steps on desktop.
 */
export function HandDrawnStepArrow({ flip = false }: { flip?: boolean }) {
  return (
    <svg
      viewBox="0 0 110 58"
      fill="none"
      aria-hidden="true"
      className={`w-24 h-12 text-[#8B6D62] dark:text-[#C4A295] overflow-visible pointer-events-none ${
        flip ? 'scale-y-[-1]' : ''
      }`}
    >
      <motion.path
        d="M4 34 C 24 14, 48 12, 54 28 C 58 40, 42 44, 40 32 C 38 18, 66 8, 98 28"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        initial={{ pathLength: 0, opacity: 0 }}
        whileInView={{ pathLength: 1, opacity: 0.9 }}
        viewport={{ once: true, amount: 0.5 }}
        transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      />
      <motion.path
        d="M88 18 L 101 29 L 86 35"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0, opacity: 0 }}
        whileInView={{ pathLength: 1, opacity: 0.9 }}
        viewport={{ once: true, amount: 0.5 }}
        transition={{ duration: 0.35, delay: 0.72 }}
      />
    </svg>
  );
}

/**
 * Expressive hand-sketched corner ink frame (organic double-line borders + tiny botanical curl)
 * so illustrations and story blocks feel handcrafted rather than boxy or plain.
 */
export function SketchbookCornerFlourish({
  position = 'top-left',
}: {
  position?: 'top-left' | 'bottom-right';
}) {
  const isBottom = position === 'bottom-right';
  return (
    <svg
      viewBox="0 0 88 88"
      fill="none"
      aria-hidden="true"
      className={`w-16 h-16 pointer-events-none text-[#A48377]/65 dark:text-[#C4A295]/55 ${
        isBottom ? 'rotate-180' : ''
      }`}
    >
      <motion.path
        d="M8 78 C 6 48, 8 24, 14 14 C 24 8, 48 6, 78 8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        initial={{ pathLength: 0, opacity: 0 }}
        whileInView={{ pathLength: 1, opacity: 1 }}
        viewport={{ once: true, amount: 0.4 }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
      />
      <motion.path
        d="M15 62 C 13 38, 15 24, 21 19 C 28 14, 46 13, 66 15"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
        strokeDasharray="4 4"
        initial={{ pathLength: 0, opacity: 0 }}
        whileInView={{ pathLength: 1, opacity: 0.7 }}
        viewport={{ once: true, amount: 0.4 }}
        transition={{ duration: 0.9, delay: 0.15 }}
      />
      {/* Tiny botanical leaf curl on corner */}
      <motion.path
        d="M14 14 C 6 8, 10 2, 19 8 C 22 2, 30 5, 22 14"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0, opacity: 0 }}
        whileInView={{ pathLength: 1, opacity: 1 }}
        viewport={{ once: true, amount: 0.4 }}
        transition={{ duration: 0.65, delay: 0.4 }}
      />
    </svg>
  );
}

/**
 * Hand-drawn botanical sprig accent for editorial headers and warm storytelling cards.
 */
export function HandDrawnLavenderSprig({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 96"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none animate-sway-slow ${className}`}
    >
      <motion.path
        d="M32 92 C 30 66, 33 40, 34 12"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        initial={{ pathLength: 0 }}
        whileInView={{ pathLength: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 0.9 }}
      />
      <motion.path
        d="M33 22 C 24 14, 18 18, 26 26 M34 24 C 42 15, 48 20, 38 28 M32 36 C 21 28, 15 34, 26 42 M33 38 C 44 30, 50 36, 38 44 M32 52 C 20 44, 14 52, 26 58 M32 54 C 44 46, 49 54, 37 60 M31 70 C 20 62, 14 70, 25 76 M32 72 C 42 64, 48 72, 37 78"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0, opacity: 0 }}
        whileInView={{ pathLength: 1, opacity: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 1.05, delay: 0.25 }}
      />
    </svg>
  );
}

/**
 * Authentic 4-color Google "G" emblem for customer-facing Google Login buttons.
 */
export function GoogleLogoMark({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}
