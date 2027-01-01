/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  safelist: ['btn-primary', 'btn-secondary', 'btn-danger', 'btn-ghost'],
  theme: {
    extend: {
      colors: {
        // Medical green
        sehat: {
          50: '#effaf6', 100: '#d6f3e9', 200: '#a8e5d4', 300: '#71d1b9', 400: '#38b59b',
          500: '#15947e', 600: '#0e7966', 700: '#095c50', 800: '#10483f', 900: '#103c35',
        },
        ink: { paper: '#faf9f7', 50:'#f7f5f3',100:'#e4ebe8',200:'#cbdad4', 900: '#0f1a14', 700: '#2c3a32', 500: '#5b6b62', 300: '#a3afa8' },
      },
      fontFamily: {sans:['"Inter Variable"','sans-serif'],display:['"Plus Jakarta Sans Variable"','sans-serif']},
      borderRadius:{lg:'8px',xl:'10px','2xl':'10px','3xl':'10px'},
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
