/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: '#FFD400', // primary yellow: CTAs, captain marker
        ink: '#111111', // text and headers
        route: '#2563EB', // route polyline
        success: '#16A34A',
        danger: '#DC2626',
      },
    },
  },
  plugins: [],
};
