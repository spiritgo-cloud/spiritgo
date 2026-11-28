/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        'paper-white': '#ffffff',
        fog: '#f5f5f5',
        graphite: '#2f2f2f',
        charcoal: '#000000',
        'ember-orange': '#ff5406',
        'signal-red-orange': '#ff3400',
        'sunset-orange': '#ff6d00',
        'verdant-green': '#00b33f',
        'sky-blue': '#00a9dd',
        'mist-blue': '#72a2c5',
        amber: '#945300',
        'alert-red': '#ff001e',
        plum: '#bd4be5',
        iris: '#5856de',
        'electric-blue': '#0099f9',
        'hairline': '#e8e8e8',
        'border-strong': '#d4d4d4',
      },
      fontFamily: {
        sans: ["'Nunito Sans'", "'DM Sans'", 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        display: ["'Nunito Sans'", "'DM Sans'", 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', "'JetBrains Mono'", 'monospace'],
      },
      borderRadius: {
        spirit: '26px',
      },
      maxWidth: {
        spirit: '1200px',
      },
    },
  },
  plugins: [],
};
