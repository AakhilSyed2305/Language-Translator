import React, { useEffect, useRef, useState } from 'react';
import {
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion';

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
 * Reusable scroll-linked scale + opacity component using Framer Motion.
 *
 * Exact scale curve:
 * - Entering viewport bottom (0.0) -> 0.75
 * - Centre of viewport (0.5)       -> 1.00
 * - Leaving viewport top (1.0)     -> 0.75
 *
 * Uses `useScroll` on a static outer wrapper (zero layout shift or transform
 * feedback loops), smoothed gently with `useSpring`, and respects
 * `prefers-reduced-motion`.
 */
export function ScrollScale({
  children,
  className = '',
  innerClassName = '',
  minScale = 0.75,
  maxScale = 1.0,
  minOpacity = 0.42,
  offset = ['start end', 'end start'],
  disabled = false,
  style,
}) {
  const wrapperRef = useRef(null);
  const prefersReducedMotion = useReducedMotion();
  const isMobile = useIsMobile();

  // Keep mobile slightly gentler while desktop runs full 0.75 -> 1.0 -> 0.75
  const effectiveMinScale = isMobile ? Math.max(minScale, 0.84) : minScale;

  const { scrollYProgress } = useScroll({
    target: wrapperRef,
    offset,
  });

  // Gentle spring removes steppiness from mouse-wheel ticks while tracking scroll tightly
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    mass: 0.25,
  });

  const scale = useTransform(
    smoothProgress,
    [0, 0.5, 1],
    [effectiveMinScale, maxScale, effectiveMinScale],
  );

  const opacity = useTransform(
    smoothProgress,
    [0, 0.24, 0.5, 0.76, 1],
    [minOpacity, 0.92, 1, 0.92, minOpacity],
  );

  const active = !disabled && !prefersReducedMotion;

  return (
    <div ref={wrapperRef} className={className}>
      <motion.div
        style={
          active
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
 * Subtle 2px metallic gold scroll progress indicator for the sticky navbar.
 */
export function ScrollProgressBar({ className = '' }) {
  const prefersReducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const smoothScaleX = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 34,
    mass: 0.2,
  });

  if (prefersReducedMotion) return null;

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX: smoothScaleX, transformOrigin: '0% 50%' }}
      className={`pointer-events-none h-[2px] w-full bg-gradient-to-r from-[#f7e5a0] via-[#b8861e] to-[#0f1116] ${className}`}
    />
  );
}

export default ScrollScale;
