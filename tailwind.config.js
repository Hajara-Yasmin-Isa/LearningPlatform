/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      // The hovering Malami: a slow bob, and a blink every few seconds.
      keyframes: {
        'malami-float': {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-6px)' },
        },
        'malami-blink': {
          '0%, 92%, 100%': { transform: 'scaleY(1)' },
          '96%': { transform: 'scaleY(0.1)' },
        },
      },
      animation: {
        'malami-float': 'malami-float 3s ease-in-out infinite',
        'malami-blink': 'malami-blink 4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}
