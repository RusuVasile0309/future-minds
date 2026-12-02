import type { Config } from "tailwindcss"

const config = {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1200px",
      },
    },
    extend: {
      screens: {
        // Desktop/tabletă cu ecran jos (laptopuri): landing-ul se compactează ca
        // banda cu parteneri să încapă în primul ecran. Vine după `lg` în CSS.
        short: { raw: "(min-width: 768px) and (max-height: 820px)" },
        // …și mai jos (ex. 1366×650, 1280×600 vizibil): compactare suplimentară.
        shorter: { raw: "(min-width: 768px) and (max-height: 720px)" },
      },
      fontFamily: {
        // Text & UI — Inter
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        // Titluri / display — Poppins
        display: ["var(--font-display)", "var(--font-sans)", "ui-sans-serif", "sans-serif"],
        // `font-serif` e repointat pe Poppins: accentul italic (ex. „începe") rămâne în familia mărcii
        serif: ["var(--font-display)", "var(--font-sans)", "ui-sans-serif", "sans-serif"],
        // Etichete numerice, scoruri, coloane de date
        mono: ["var(--font-mono)", "ui-monospace", "Menlo", "monospace"],
      },
      colors: {
        // Paleta de brand FutureMinds (din identitatea vizuală)
        brand: {
          ink: "#1E2F40",     // navy profund — titluri, text principal
          deep: "#1E2F40",    // (alias istoric) navy
          slate: "#44586D",   // text secundar
          primary: "#4D6B8A", // albastru-ardezie — accent / interacțiune
          steel: "#56697C",   // ardezie neutră
          sky: "#A9C2D9",     // albastru deschis
          light: "#A9C2D9",   // (alias istoric) albastru deschis
          mist: "#D5DEE7",    // borduri, puncte de fundal
          tint: "#EEF2F6",    // suprafețe foarte deschise
          amber: "#F2B544",   // accent cald, folosit punctual
        },
        // Sistem shadcn (mapat pe albastruri în globals.css)
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        // Tranziția pașilor din formular (înainte / înapoi)
        "step-in-right": {
          from: { opacity: "0", transform: "translateX(24px)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        "step-in-left": {
          from: { opacity: "0", transform: "translateX(-24px)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        // Tranziția „carusel" a pașilor: cele două panouri (ieșire + intrare) alunecă
        // simultan pe orizontală. Sensul: *-in = panoul care intră, *-out = cel care iese.
        "carousel-in-right": {
          from: { transform: "translateX(100%)" },
          to: { transform: "translateX(0)" },
        },
        "carousel-in-left": {
          from: { transform: "translateX(-100%)" },
          to: { transform: "translateX(0)" },
        },
        "carousel-out-left": {
          from: { transform: "translateX(0)" },
          to: { transform: "translateX(-100%)" },
        },
        "carousel-out-right": {
          from: { transform: "translateX(0)" },
          to: { transform: "translateX(100%)" },
        },
        // Intrări reutilizabile — încărcare pagină, dezvăluiri la scroll, micro-interacțiuni.
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "fade-rise": {
          from: { opacity: "0", transform: "translateY(12px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "scale-in": {
          from: { opacity: "0", transform: "scale(0.96)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        "modal-in": {
          from: { opacity: "0", transform: "translateY(8px) scale(0.98)" },
          to: { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "slide-down": {
          from: { opacity: "0", transform: "translateY(-6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        // Plutire ambientală lentă pentru petele blur din hero.
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-16px)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "step-in-right": "step-in-right 0.35s cubic-bezier(0.16, 1, 0.3, 1)",
        "step-in-left": "step-in-left 0.35s cubic-bezier(0.16, 1, 0.3, 1)",
        "carousel-in-right": "carousel-in-right 0.5s cubic-bezier(0.65, 0, 0.35, 1) both",
        "carousel-in-left": "carousel-in-left 0.5s cubic-bezier(0.65, 0, 0.35, 1) both",
        "carousel-out-left": "carousel-out-left 0.5s cubic-bezier(0.65, 0, 0.35, 1) both",
        "carousel-out-right": "carousel-out-right 0.5s cubic-bezier(0.65, 0, 0.35, 1) both",
        "fade-in": "fade-in 0.5s ease-out both",
        "fade-rise": "fade-rise 0.6s cubic-bezier(0.16, 1, 0.3, 1) both",
        "scale-in": "scale-in 0.4s cubic-bezier(0.16, 1, 0.3, 1) both",
        "modal-in": "modal-in 0.3s cubic-bezier(0.16, 1, 0.3, 1) both",
        "slide-down": "slide-down 0.25s ease-out both",
        float: "float 7s ease-in-out infinite",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config

export default config
