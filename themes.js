// ==========================================================
// BUILT-IN THEME PRESETS
// ==========================================================

export const THEME_PRESETS = {
  christmas: {
    name: "🎄 Christmas Classic",
    css: "" // Uses default theme.css
  },
  nye: {
    name: "🥂 NYE Midnight",
    css: `:root {
  --bg:            #0B0F1E;
  --panel:         #151C36;
  --tile:          #1F2A4D;
  --tile-used:     #090C18;
  --accent:        #D4AF37;
  --accent-dark:   #8C6D14;
  --highlight:     #F7E7CE;
  --success:       #38BDF8;
  --text:          #F8FAFC;
  --text-on-light: #0B0F1E;
  --podium-1:      #F5D061;
  --podium-2:      #E2E8F0;
  --podium-3:      #C08457;
  --confetti:      #D4AF37, #F7E7CE, #FFFFFF, #38BDF8;
}`
  },
  retro_tv: {
    name: "🎡 Retro TV Studio (Game Show)",
    css: `:root {
  --bg:            #1A0B2E;
  --panel:         #2A144D;
  --tile:          #3B1D6B;
  --tile-used:     #140824;
  --accent:        #FF2E63;
  --accent-dark:   #9E1238;
  --highlight:     #FFD166;
  --success:       #06D6A0;
  --text:          #FFF8F0;
  --text-on-light: #1A0B2E;
  --podium-1:      #FFD166;
  --podium-2:      #E0E7FF;
  --podium-3:      #FF8C42;
  --confetti:      #FF2E63, #FFD166, #06D6A0, #38BDF8;
}`
  },
  birthday: {
    name: "🎂 Birthday Bash",
    css: `:root {
  --bg:            #24113A;
  --panel:         #381B59;
  --tile:          #4E277A;
  --tile-used:     #1B0C2B;
  --accent:        #FF4D8D;
  --accent-dark:   #A61C50;
  --highlight:     #FFE066;
  --success:       #2EC4B6;
  --text:          #FFFFFF;
  --text-on-light: #24113A;
  --podium-1:      #FFE066;
  --podium-2:      #E2E8F0;
  --podium-3:      #FF9F1C;
  --confetti:      #FF4D8D, #FFE066, #2EC4B6, #A855F7;
}`
  },
  halloween: {
    name: "🎃 Spooky Halloween",
    css: `:root {
  --bg:            #141118;
  --panel:         #221B29;
  --tile:          #32263D;
  --tile-used:     #0D0A10;
  --accent:        #F97316;
  --accent-dark:   #9A3412;
  --highlight:     #FACC15;
  --success:       #A855F7;
  --text:          #FAF5FF;
  --text-on-light: #141118;
  --podium-1:      #F97316;
  --podium-2:      #D8B4FE;
  --podium-3:      #FACC15;
  --confetti:      #F97316, #A855F7, #FACC15, #FFFFFF;
}`
  },
  general: {
    name: "✨ Modern Slate (General)",
    css: `:root {
  --bg:            #0F172A;
  --panel:         #1E293B;
  --tile:          #334155;
  --tile-used:     #0B1120;
  --accent:        #E11D48;
  --accent-dark:   #881337;
  --highlight:     #38BDF8;
  --success:       #6366F1;
  --text:          #F8FAFC;
  --text-on-light: #0F172A;
  --podium-1:      #F59E0B;
  --podium-2:      #CBD5E1;
  --podium-3:      #D97706;
  --confetti:      #38BDF8, #6366F1, #E11D48, #F59E0B;
}`
  }
};
