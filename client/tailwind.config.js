/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  safelist: ['btn-primary', 'btn-secondary', 'btn-danger', 'btn-ghost'],
  theme: {
    extend: {
      colors: {
        // Medical green
        sehat: {
          50: '#effaf3', 100: '#d8f3e1', 200: '#b4e6c6', 300: '#82d2a2', 400: '#4fb87c',
          500: '#2b9d62', 600: '#1d7f4e', 700: '#186541', 800: '#165036', 900: '#13422d',
        },
        ink: { 900: '#0f1a14', 700: '#2c3a32', 500: '#5b6b62', 300: '#a3afa8' },
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans Variable"', '"Inter Variable"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(15,26,20,.04), 0 8px 24px -12px rgba(15,26,20,.12)',
      },
      keyframes: {
        'fade-up': { '0%': { opacity: '0', transform: 'translateY(10px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
      },
      animation: { 'fade-up': 'fade-up .45s ease-out both' },
    },
  },
  plugins: [],
}
