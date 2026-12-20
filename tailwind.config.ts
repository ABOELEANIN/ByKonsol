import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // ByKONSOL Design System v1.0
        byk: {
          bg:      'var(--byk-bg)',
          surface: 'var(--byk-surface)',
          border:  'var(--byk-border)',
          muted:   'var(--byk-muted)',
          dim:     'var(--byk-dim)',
          sub:     'var(--byk-sub)',
          text:    'var(--byk-text)',
          white:   '#FFFFFF',
          sky:     '#38BDF8',
          indigo:  '#6366F1',
          violet:  '#A855F7',
          // Module accents
          fou:     '#38BDF8',
          fin:     '#A855F7',
          lou:     '#22C55E',
          lin:     '#F97316',
          tad:     '#FBBF24',
          drw:     '#60A5FA',
          fzn:     '#34D399',
          scz:     '#C084FC',
          edf:     '#FB7185',
        },
      },
      fontFamily: {
        mark:  ['Orbitron', 'sans-serif'],
        ui:    ['Exo 2', 'sans-serif'],
        mono:  ['Share Tech Mono', 'monospace'],
      },
      backgroundImage: {
        'byk-gradient': 'linear-gradient(90deg, #38BDF8, #6366F1, #A855F7)',
      },
      boxShadow: {
        'glow-sky':    '0 0 20px rgba(56,189,248,0.2)',
        'glow-indigo': '0 0 20px rgba(99,102,241,0.2)',
        'glow-violet': '0 0 20px rgba(168,85,247,0.2)',
      },
    },
  },
  plugins: [],
}

export default config
