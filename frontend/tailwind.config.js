/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        pace: {
          ink: '#0B1220',
          slate: '#1E293B',
          muted: '#64748B',
          canvas: '#F8FAFC',
          surface: '#FFFFFF',
          border: '#E2E8F0',
          accent: '#059669',
          accentHover: '#047857',
          accentSoft: '#ECFDF5',
        },
      },
    },
  },
  plugins: [],
};
