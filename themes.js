// ==========================================================
// BUILT-IN THEME PRESETS (Themes 2.0)
// Each theme sets colors, a display + body font pair, the big-screen
// background, the title style and an animated background effect (--fx).
// "christmas" uses the defaults in theme.css.
// ==========================================================

const FONTS = {
  fraunces: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,800&family=Manrope:wght@400;500;600;700;800&display=swap",
  playfair: "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;900&family=Manrope:wght@400;500;600;700;800&display=swap",
  anton: "https://fonts.googleapis.com/css2?family=Anton&family=Manrope:wght@400;500;600;700;800&display=swap",
  unbounded: "https://fonts.googleapis.com/css2?family=Unbounded:wght@500;700;800&family=Manrope:wght@400;500;600;700;800&display=swap",
  baloo: "https://fonts.googleapis.com/css2?family=Baloo+2:wght@600;800&family=Manrope:wght@400;500;600;700;800&display=swap",
  creepster: "https://fonts.googleapis.com/css2?family=Creepster&family=Manrope:wght@400;500;600;700;800&display=swap",
  sora: "https://fonts.googleapis.com/css2?family=Sora:wght@600;800&family=Manrope:wght@400;500;600;700;800&display=swap"
};

export const THEME_PRESETS = {
  christmas: {
    name: "🎄 Christmas Classic",
    css: "" // Uses default theme.css
  },

  nye: {
    name: "🥂 NYE Midnight",
    css: `:root {
  --bg: #070A18; --bg-deep: #03050D; --panel: #11172F; --tile: #1B2348; --tile-used: #070A16;
  --accent: #D4AF37; --accent-dark: #8C6D14; --accent-2: #6D7CFF; --highlight: #F3D27A;
  --success: #4FD1A5; --warn: #F5B942; --danger: #F06272;
  --text: #F6F3EA; --text-on-light: #0B0F1E;
  --font-display: 'Playfair Display', Georgia, serif;
  --font-url: "${FONTS.playfair}";
  --title-grad: linear-gradient(180deg, #FFFFFF 0%, #F3D27A 60%, #B8902C 100%);
  --stage-bg:
    radial-gradient(60% 55% at 50% 0%, rgba(109,124,255,.28), transparent 70%),
    radial-gradient(45% 45% at 50% 110%, rgba(212,175,55,.25), transparent 70%),
    #070A18;
  --fx: sparkle;
  --podium-1: #F5D061; --podium-2: #E2E8F0; --podium-3: #C08457;
  --confetti: #D4AF37, #F7E7CE, #FFFFFF, #6D7CFF;
}`
  },

  retro_tv: {
    name: "🎤 Game Show Gold",
    css: `:root {
  --bg: #1A0630; --bg-deep: #0F021D; --panel: #2A0F4A; --tile: #3B1A66; --tile-used: #140824;
  --accent: #FF2E63; --accent-dark: #9E1238; --accent-2: #00C2FF; --highlight: #FFD23F;
  --success: #22E39A; --warn: #FFB020; --danger: #FF4D6D;
  --text: #FFFAF0; --text-on-light: #1A0B2E;
  --font-display: 'Anton', Impact, sans-serif;
  --font-url: "${FONTS.anton}";
  --title-transform: uppercase; --title-tracking: 0.02em;
  --title-grad: linear-gradient(180deg, #FFF6C9 0%, #FFD23F 55%, #FF9F1C 100%);
  --stage-bg:
    repeating-conic-gradient(from -90deg at 50% 125%, rgba(255,255,255,.055) 0deg 5deg, transparent 5deg 10deg),
    radial-gradient(60% 60% at 50% 110%, rgba(255,46,99,.45), transparent 70%),
    #1A0630;
  --fx: bulbs;
  --podium-1: #FFD23F; --podium-2: #E0E7FF; --podium-3: #FF8C42;
  --confetti: #FF2E63, #FFD23F, #22E39A, #00C2FF;
}`
  },

  neon: {
    name: "👾 Neon Arcade",
    css: `:root {
  --bg: #05050C; --bg-deep: #020206; --panel: #0D0D1F; --tile: #17173A; --tile-used: #06060F;
  --accent: #FF3DF2; --accent-dark: #8A1C83; --accent-2: #2EF2FF; --highlight: #F9F871;
  --success: #39FF9F; --warn: #FFC93D; --danger: #FF4F7B;
  --text: #EEFCFF; --text-on-light: #05050C;
  --font-display: 'Unbounded', system-ui, sans-serif;
  --font-url: "${FONTS.unbounded}";
  --title-tracking: -0.02em;
  --title-grad: linear-gradient(90deg, #2EF2FF 0%, #FF3DF2 100%);
  --stage-bg:
    linear-gradient(rgba(46,242,255,.07) 1px, transparent 1px) 0 0 / 100% 6.25%,
    linear-gradient(90deg, rgba(46,242,255,.07) 1px, transparent 1px) 0 0 / 3.5% 100%,
    radial-gradient(55% 60% at 50% 110%, rgba(255,61,242,.3), transparent 70%),
    #05050C;
  --fx: neon;
  --podium-1: #F9F871; --podium-2: #2EF2FF; --podium-3: #FF3DF2;
  --confetti: #FF3DF2, #2EF2FF, #F9F871, #39FF9F;
}`
  },

  birthday: {
    name: "🎂 Birthday Bash",
    css: `:root {
  --bg: #24113A; --bg-deep: #160926; --panel: #381B59; --tile: #4E277A; --tile-used: #1B0C2B;
  --accent: #FF4D8D; --accent-dark: #A61C50; --accent-2: #2EC4B6; --highlight: #FFE066;
  --success: #2EC4B6; --warn: #FF9F1C; --danger: #FF5D73;
  --text: #FFFFFF; --text-on-light: #24113A;
  --font-display: 'Baloo 2', system-ui, sans-serif;
  --font-url: "${FONTS.baloo}";
  --title-grad: linear-gradient(180deg, #FFFFFF 0%, #FFE066 50%, #FF9F1C 100%);
  --stage-bg:
    radial-gradient(50% 50% at 15% 10%, rgba(255,77,141,.35), transparent 70%),
    radial-gradient(50% 50% at 90% 90%, rgba(46,196,182,.3), transparent 70%),
    #24113A;
  --fx: bubbles;
  --podium-1: #FFE066; --podium-2: #E2E8F0; --podium-3: #FF9F1C;
  --confetti: #FF4D8D, #FFE066, #2EC4B6, #A855F7;
}`
  },

  halloween: {
    name: "🎃 Spooky Halloween",
    css: `:root {
  --bg: #141118; --bg-deep: #0A080D; --panel: #221B29; --tile: #32263D; --tile-used: #0D0A10;
  --accent: #F97316; --accent-dark: #9A3412; --accent-2: #A855F7; --highlight: #FACC15;
  --success: #84CC16; --warn: #FB923C; --danger: #EF4444;
  --text: #FAF5FF; --text-on-light: #141118;
  --font-display: 'Creepster', 'Impact', sans-serif;
  --font-url: "${FONTS.creepster}";
  --title-tracking: 0.03em;
  --title-grad: linear-gradient(180deg, #FFEDD5 0%, #F97316 70%, #9A3412 100%);
  --stage-bg:
    radial-gradient(60% 50% at 50% 115%, rgba(249,115,22,.35), transparent 70%),
    radial-gradient(40% 40% at 85% 0%, rgba(168,85,247,.25), transparent 70%),
    #141118;
  --fx: embers;
  --podium-1: #F97316; --podium-2: #D8B4FE; --podium-3: #FACC15;
  --confetti: #F97316, #A855F7, #FACC15, #FFFFFF;
}`
  },

  general: {
    name: "✨ Modern Slate",
    css: `:root {
  --bg: #0F172A; --bg-deep: #080D1A; --panel: #1E293B; --tile: #334155; --tile-used: #0B1120;
  --accent: #E11D48; --accent-dark: #881337; --accent-2: #6366F1; --highlight: #38BDF8;
  --success: #22C55E; --warn: #F59E0B; --danger: #F43F5E;
  --text: #F8FAFC; --text-on-light: #0F172A;
  --font-display: 'Sora', system-ui, sans-serif;
  --font-url: "${FONTS.sora}";
  --title-tracking: -0.02em;
  --title-grad: linear-gradient(180deg, #F8FAFC 0%, #38BDF8 100%);
  --stage-bg:
    radial-gradient(60% 55% at 50% -5%, rgba(99,102,241,.3), transparent 70%),
    radial-gradient(45% 45% at 100% 100%, rgba(56,189,248,.18), transparent 70%),
    #0F172A;
  --fx: sparkle;
  --podium-1: #F59E0B; --podium-2: #CBD5E1; --podium-3: #D97706;
  --confetti: #38BDF8, #6366F1, #E11D48, #F59E0B;
}`
  },

  studio: {
    name: "🏢 Studio Pro (Corporate)",
    css: `:root {
  --bg: #0B1220; --bg-deep: #060A14; --panel: #131C2E; --tile: #1E2A42; --tile-used: #0A0F1A;
  --accent: #2563EB; --accent-dark: #1E3A8A; --accent-2: #14B8A6; --highlight: #5EEAD4;
  --success: #22C55E; --warn: #F59E0B; --danger: #EF4444;
  --text: #F1F5F9; --text-on-light: #0B1220;
  --font-display: 'Sora', system-ui, sans-serif;
  --font-url: "${FONTS.sora}";
  --title-tracking: -0.02em;
  --title-grad: linear-gradient(180deg, #FFFFFF 0%, #5EEAD4 100%);
  --stage-bg:
    radial-gradient(70% 60% at 50% -15%, rgba(37,99,235,.35), transparent 70%),
    radial-gradient(40% 40% at 100% 100%, rgba(20,184,166,.18), transparent 70%),
    #0B1220;
  --fx: none;
  --podium-1: #5EEAD4; --podium-2: #CBD5E1; --podium-3: #93C5FD;
  --confetti: #2563EB, #14B8A6, #5EEAD4, #FFFFFF;
}`
  }
};

export const DEFAULT_FONT_URL = FONTS.fraunces;
