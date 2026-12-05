/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: { extend: {
    colors: { navy: { DEFAULT: '#0B1F3A', dark: '#071529', light: '#14305A' }, primary: { DEFAULT: '#2563EB', dark: '#1D4ED8', light: '#3B82F6', soft: '#EFF6FF' }, amberx: '#F59E0B' },
    fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
    boxShadow: { float: '0 20px 50px -12px rgba(11,31,58,0.18)', card: '0 8px 30px -8px rgba(11,31,58,0.12)', soft: '0 4px 20px -4px rgba(11,31,58,0.08)' },
  } },
  plugins: [],
}
