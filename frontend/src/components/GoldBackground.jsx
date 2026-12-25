import React from 'react';
import FloatingGoldBalls from './FloatingGoldBalls.jsx';

/**
 * Full-page premium gold silk / gold cloth background spanning from hero to footer.
 * Combines the generated photorealistic gold satin texture (with soft CSS silk
 * fold fallback), diffused warm lighting vignette for effortless readability, and
 * interactive floating metallic gold balls behind all application content.
 */
export default function GoldBackground({ children }) {
  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-[#c89f43]">
      {/* Fixed/spanning realistic gold silk cloth fabric layer */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
      >
        {/* Sculpted CSS gold silk fold fallback — looks rich even before image loads */}
        <div
          className="absolute inset-0"
          style={{
            background: [
              'linear-gradient(128deg, #a77920 0%, #d4ae4f 18%, #edd07c 32%, #be9130 47%, #e7c66b 63%, #9e711c 80%, #cfa747 100%)',
            ].join(', '),
          }}
        />
        {/* Subtle cross-sheen satin fold highlights */}
        <div
          className="absolute inset-0 opacity-60"
          style={{
            background: [
              'radial-gradient(ellipse 65% 40% at 15% 18%, rgba(255,244,200,0.48), transparent 68%)',
              'radial-gradient(ellipse 70% 45% at 88% 36%, rgba(120,82,14,0.34), transparent 70%)',
              'radial-gradient(ellipse 60% 42% at 22% 78%, rgba(128,88,16,0.3), transparent 72%)',
              'radial-gradient(ellipse 68% 45% at 80% 88%, rgba(255,238,180,0.44), transparent 68%)',
            ].join(', '),
          }}
        />

        {/* Cloth background image — user-uploaded white & gold silk cloth */}
        <img
          src="/gold-cloth-bg.jpg"
          alt=""
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          style={{ filter: 'saturate(0.92) brightness(0.96)' }}
          className="absolute inset-0 h-full w-full select-none object-cover object-center"
        />

        {/* Subtle dulling overlay — preserves white & gold silk colors without darkening */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(30,26,20,0.06) 0%, rgba(30,26,20,0.09) 52%, rgba(26,22,16,0.12) 100%)',
          }}
        />
      </div>

      {/* Interactive floating metallic gold balls across full page height */}
      <div className="pointer-events-none absolute inset-0 z-[1]">
        <FloatingGoldBalls />
      </div>

      {/* Application content strictly above background & balls */}
      <div className="relative z-10 flex min-h-screen flex-col">
        {children}
      </div>
    </div>
  );
}
