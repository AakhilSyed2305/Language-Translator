/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Montserrat', 'Inter', 'system-ui', 'sans-serif'],
        sans: [
          'Inter',
          'Noto Sans',
          'Noto Sans Telugu',
          'Noto Sans Devanagari',
          'Noto Sans Tamil',
          'Noto Sans Kannada',
          'Noto Sans Malayalam',
          'Noto Sans Arabic',
          'system-ui',
          'sans-serif',
        ],
      },
      colors: {
        gold: {
          50: '#fefcf3',
          100: '#fcf4d7',
          200: '#f7e5a8',
          300: '#efd070',
          400: '#e2b541',
          500: '#c99422',
          600: '#a87416',
          700: '#855713',
          800: '#6c4516',
          900: '#5a3917',
        },
        brand: {
          50: '#fefcf3',
          100: '#fcf4d7',
          200: '#f7e5a8',
          300: '#efd070',
          400: '#e2b541',
          500: '#c99422',
          600: '#111318',
          700: '#1f232b',
          800: '#2d323d',
          900: '#0b0c10',
        },
      },
      boxShadow: {
        soft: '0 8px 30px -12px rgba(15, 23, 42, 0.08), 0 2px 10px -4px rgba(201, 148, 34, 0.08)',
        card: '0 18px 48px -22px rgba(15, 23, 42, 0.11), 0 4px 16px -6px rgba(201, 148, 34, 0.10)',
        gold: '0 12px 32px -12px rgba(201, 148, 34, 0.35)',
      },
      keyframes: {
        'pulse-bar': {
          '0%, 100%': { transform: 'scaleY(0.35)' },
          '50%': { transform: 'scaleY(1)' },
        },
        'slide-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
      },
      animation: {
        'pulse-bar': 'pulse-bar 0.9s ease-in-out infinite',
        'slide-up': 'slide-up 0.25s ease-out',
        'fade-in': 'fade-in 0.2s ease-out',
      },
    },
  },
  plugins: [],
};
