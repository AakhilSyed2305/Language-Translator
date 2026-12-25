import React, { useEffect, useRef } from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'framer-motion';

/**
 * 12 curated metallic 3D gold spheres distributed gracefully across the full
 * page height (top hero, mid studio, capabilities, and footer).
 * Kept near the left/right margins and soft background depths so they never
 * clutter or block text, dropdowns, or controls.
 */
const GOLD_BALLS = [
  // Top / Hero band
  { id: 'b1', top: '4%',  left: '4%',  size: 86, driftX: 14, driftY: 36, duration: 11, delay: 0.0, blur: 0, opacity: 0.92, travelsDown: true },
  { id: 'b2', top: '11%', left: '89%', size: 46, driftX: -12, driftY: 28, duration: 9.5, delay: 0.6, blur: 0, opacity: 0.88, travelsDown: true },
  { id: 'b3', top: '18%', left: '16%', size: 28, driftX: 16, driftY: 22, duration: 8.2, delay: 1.2, blur: 0.5, opacity: 0.82, travelsDown: false },
  { id: 'b4', top: '22%', left: '94%', size: 72, driftX: -18, driftY: 48, duration: 13, delay: 0.3, blur: 1, opacity: 0.78, travelsDown: true },

  // Middle / Translator Studio band
  { id: 'b5', top: '38%', left: '2%',  size: 56, driftX: 18, driftY: 44, duration: 12.2, delay: 0.9, blur: 0.5, opacity: 0.84, travelsDown: true },
  { id: 'b6', top: '46%', left: '93%', size: 38, driftX: -14, driftY: 34, duration: 10.4, delay: 1.8, blur: 0, opacity: 0.86, travelsDown: true },
  { id: 'b7', top: '57%', left: '8%',  size: 32, driftX: 14, driftY: 30, duration: 9.1, delay: 0.4, blur: 0.5, opacity: 0.78, travelsDown: false },
  { id: 'b8', top: '64%', left: '88%', size: 68, driftX: -16, driftY: 40, duration: 13.5, delay: 1.5, blur: 1, opacity: 0.8, travelsDown: true },

  // Lower / Capabilities & Footer band
  { id: 'b9',  top: '78%', left: '3%',  size: 74, driftX: 15, driftY: 32, duration: 12.8, delay: 0.2, blur: 1, opacity: 0.82, travelsDown: true },
  { id: 'b10', top: '84%', left: '91%', size: 48, driftX: -14, driftY: 26, duration: 10.0, delay: 1.1, blur: 0, opacity: 0.9, travelsDown: false },
  { id: 'b11', top: '91%', left: '14%', size: 26, driftX: 12, driftY: 18, duration: 8.6, delay: 0.7, blur: 0, opacity: 0.82, travelsDown: false },
  { id: 'b12', top: '93%', left: '78%', size: 58, driftX: -14, driftY: 20, duration: 11.4, delay: 1.6, blur: 0.5, opacity: 0.86, travelsDown: false },
];

const SPHERE_GRADIENT =
  'radial-gradient(circle at 30% 26%, #fff9dc 0%, #f5d878 24%, #cf9a2a 56%, #8f6012 84%, #6a440b 100%)';

const SPRING_CONFIG = { stiffness: 120, damping: 14, mass: 0.7 };
const REPULSE_RADIUS = 175;
const MAX_PUSH = 62;

function GoldBall({ ball, prefersReducedMotion }) {
  const elRef = useRef(null);

  // Motion values update GPU transforms directly with ZERO React re-renders
  const targetX = useMotionValue(0);
  const targetY = useMotionValue(0);
  const springX = useSpring(targetX, SPRING_CONFIG);
  const springY = useSpring(targetY, SPRING_CONFIG);

  // Localized cloth-wave reaction driven by ball proximity / cursor push
  const rawWave = useMotionValue(0);
  const waveIntensity = useSpring(rawWave, { stiffness: 90, damping: 16, mass: 0.6 });
  const rawWaveScale = useMotionValue(1);
  const waveScale = useSpring(rawWaveScale, { stiffness: 80, damping: 15, mass: 0.7 });

  useEffect(() => {
    if (prefersReducedMotion) return undefined;

    const handlePointerMove = (event) => {
      const node = elRef.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      const dx = centerX - event.clientX;
      const dy = centerY - event.clientY;
      const distance = Math.hypot(dx, dy);

      if (distance > 0 && distance < REPULSE_RADIUS) {
        const strength = (1 - distance / REPULSE_RADIUS) ** 1.35;
        const push = strength * MAX_PUSH;
        targetX.set((dx / distance) * push);
        targetY.set((dy / distance) * push);
        // Stronger localized silk fabric wave when cursor pushes the ball
        rawWave.set(Math.min(1, 0.3 + strength * 0.7));
        rawWaveScale.set(1 + strength * 0.42);
      } else {
        targetX.set(0);
        targetY.set(0);
        rawWave.set(0);
        rawWaveScale.set(1);
      }
    };

    const handlePointerLeave = () => {
      targetX.set(0);
      targetY.set(0);
      rawWave.set(0);
      rawWaveScale.set(1);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [prefersReducedMotion, targetX, targetY, rawWave, rawWaveScale]);

  return (
    <motion.div
      ref={elRef}
      style={{
        top: ball.top,
        left: ball.left,
        width: ball.size,
        height: ball.size,
        x: springX,
        y: springY,
        opacity: ball.opacity,
        filter: ball.blur ? `blur(${ball.blur}px)` : undefined,
        willChange: 'transform',
      }}
      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
      aria-hidden="true"
    >
      {/* Localized silk cloth wave ripple rendered strictly BEHIND the sphere */}
      {!prefersReducedMotion && (
        <>
          {/* Ambient subtle fabric bend (always softly ripples during normal float) */}
          <motion.span
            aria-hidden="true"
            animate={{
              x: [0, ball.driftX, -ball.driftX * 0.5, 0],
              y: ball.travelsDown
                ? [0, ball.driftY, ball.driftY * 0.45, 0]
                : [0, -ball.driftY * 0.7, ball.driftY * 0.4, 0],
              scale: [1.28, 1.72, 1.28],
              opacity: [0.24, 0.09, 0.24],
            }}
            transition={{
              duration: ball.duration,
              repeat: Infinity,
              ease: 'easeInOut',
              delay: ball.delay,
            }}
            style={{
              background:
                'radial-gradient(circle, rgba(58,36,6,0.22) 22%, rgba(255,238,184,0.38) 46%, rgba(92,60,12,0.18) 62%, transparent 74%)',
            }}
            className="pointer-events-none absolute -inset-4 z-0 rounded-full blur-[2px]"
          />

          {/* Stronger fabric wave crest + shadow trough triggered by mouse hover / push */}
          <motion.span
            aria-hidden="true"
            animate={{
              x: [0, ball.driftX, -ball.driftX * 0.5, 0],
              y: ball.travelsDown
                ? [0, ball.driftY, ball.driftY * 0.45, 0]
                : [0, -ball.driftY * 0.7, ball.driftY * 0.4, 0],
            }}
            transition={{
              duration: ball.duration,
              repeat: Infinity,
              ease: 'easeInOut',
              delay: ball.delay,
            }}
            style={{
              scale: waveScale,
              opacity: waveIntensity,
              background:
                'radial-gradient(circle, transparent 28%, rgba(48,30,4,0.32) 44%, rgba(255,242,190,0.54) 56%, rgba(84,54,10,0.24) 68%, transparent 78%)',
            }}
            className="pointer-events-none absolute -inset-8 z-0 rounded-full blur-[3px]"
          />

          {/* Secondary crisp silk ripple ring expanding slightly further on push */}
          <motion.span
            aria-hidden="true"
            animate={{
              x: [0, ball.driftX, -ball.driftX * 0.5, 0],
              y: ball.travelsDown
                ? [0, ball.driftY, ball.driftY * 0.45, 0]
                : [0, -ball.driftY * 0.7, ball.driftY * 0.4, 0],
              scale: [1.1, 1.5, 1.1],
            }}
            transition={{
              duration: ball.duration,
              repeat: Infinity,
              ease: 'easeInOut',
              delay: ball.delay,
            }}
            style={{
              opacity: waveIntensity,
              boxShadow:
                '0 0 0 2px rgba(255,240,185,0.42), 0 0 14px 4px rgba(72,46,8,0.26)',
            }}
            className="pointer-events-none absolute -inset-6 z-0 rounded-full"
          />
        </>
      )}

      <motion.div
        animate={
          prefersReducedMotion
            ? undefined
            : {
                x: [0, ball.driftX, -ball.driftX * 0.5, 0],
                y: ball.travelsDown
                  ? [0, ball.driftY, ball.driftY * 0.45, 0]
                  : [0, -ball.driftY * 0.7, ball.driftY * 0.4, 0],
                scale: [1, 1.03, 0.98, 1],
              }
        }
        transition={
          prefersReducedMotion
            ? undefined
            : {
                duration: ball.duration,
                repeat: Infinity,
                ease: 'easeInOut',
                delay: ball.delay,
              }
        }
        style={{ background: SPHERE_GRADIENT }}
        className="relative z-10 h-full w-full rounded-full shadow-[0_18px_36px_-10px_rgba(68,42,6,0.48),inset_-6px_-10px_18px_rgba(74,45,6,0.38),inset_6px_6px_14px_rgba(255,249,220,0.65)]"
      >
        {/* Crisp studio specular highlight */}
        <span
          className="absolute left-[20%] top-[16%] h-[24%] w-[30%] -rotate-12 rounded-full opacity-75 blur-[1.5px]"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(255,255,255,0.95) 0%, rgba(255,248,215,0) 75%)',
          }}
        />
        {/* Subtle bottom bounce rim light */}
        <span
          className="absolute bottom-[10%] right-[16%] h-[16%] w-[34%] rotate-12 rounded-full opacity-35 blur-[2px]"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(255,232,150,0.9) 0%, rgba(255,232,150,0) 78%)',
          }}
        />
      </motion.div>
    </motion.div>
  );
}

/**
 * Reusable interactive floating metallic gold spheres background layer.
 * Uses `pointer-events-none` so it never intercepts clicks, dropdowns,
 * text selection, or microphone controls.
 */
export default function FloatingGoldBalls() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {GOLD_BALLS.map((ball) => (
        <GoldBall
          key={ball.id}
          ball={ball}
          prefersReducedMotion={prefersReducedMotion}
        />
      ))}
    </div>
  );
}
