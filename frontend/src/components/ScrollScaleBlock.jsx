import React, { useEffect, useRef, useState } from 'react';
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'framer-motion';

/**
 * Tracks whether the viewport is narrow (< 640px) so scale values can stay
 * refined and avoid clipping or excessive zooming on mobile screens.
 */
function useIsMobile(breakpointPx = 640) {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < breakpointPx : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia(`(max-width: ${breakpointPx - 1}px)`);
    const update = () => setIsMobile(mq.matches);
    update();
    if (mq.addEventListener) {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, [breakpointPx]);

  return isMobile;
}

/**
 * Reusable scroll-linked scale + opacity wrapper powered by Framer Motion's
 * `useScroll` and `useTransform`.
 *
 * - Enters viewport bottom (progress = 0) at `minScale` (default 0.85)
 * - Reaches viewport center (progress = 0.5) at `maxScale` (default 1.05)
 * - Exits viewport top (progress = 1) back at `minScale` (default 0.85)
 *
 * Measuring scroll on a static outer wrapper avoids transform measurement
 * feedback loops and eliminates layout shift.
 *
 * Respects the user's `prefers-reduced-motion` accessibility setting.
 */
export function ScrollScaleBlock({
  children,
  className = '',
  innerClassName = '',
  minScale = 0.85,
  maxScale = 1.05,
  minOpacity = 0.45,
  mobileMinScale = 0.92,
  mobileMaxScale = 1.02,
  offset = ['start end', 'end start'],
  responsive = true,
  disabled = false,
  style,
}) {
  const containerRef = useRef(null);
  const prefersReducedMotion = useReducedMotion();
  const isMobile = useIsMobile();

  const effectiveMinScale =
    responsive && isMobile ? Math.max(minScale, mobileMinScale) : minScale;
  const effectiveMaxScale =
    responsive && isMobile ? Math.min(maxScale, mobileMaxScale) : maxScale;

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset,
  });

  // Directly scroll-driven scale: 0.85 -> 1.05 (center) -> 0.85
  const scale = useTransform(
    scrollYProgress,
    [0, 0.5, 1],
    [effectiveMinScale, effectiveMaxScale, effectiveMinScale],
  );

  // Smooth opacity curve keeping content legible near viewport center
  const opacity = useTransform(
    scrollYProgress,
    [0, 0.24, 0.5, 0.76, 1],
    [minOpacity, 0.92, 1, 0.92, minOpacity],
  );

  const shouldAnimate = !disabled && !prefersReducedMotion;

  return (
    <div ref={containerRef} className={className}>
      <motion.div
        style={
          shouldAnimate
            ? {
                scale,
                opacity,
                transformOrigin: 'center center',
                willChange: 'transform, opacity',
                ...style,
              }
            : style
        }
        className={innerClassName}
      >
        {children}
      </motion.div>
    </div>
  );
}

/**
 * Subtle 2px champagne-gold reading/scroll progress bar attached to the navbar.
 * Driven directly by `useScroll` + `useTransform` on the document scroll position.
 */
export function ScrollProgressBar({ className = '' }) {
  const prefersReducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useTransform(scrollYProgress, [0, 1], [0, 1]);

  if (prefersReducedMotion) return null;

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX, transformOrigin: '0% 50%' }}
      className={`pointer-events-none h-[2px] w-full bg-gradient-to-r from-[#f1d276] via-[#c99422] to-[#0f1116] ${className}`}
    />
  );
}

export default ScrollScaleBlock;
