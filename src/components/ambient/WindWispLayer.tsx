export function WindWispLayer() {
  return (
    <div className="amb-layer amb-wind" aria-hidden="true">
      {/* Traço de vento 1 — brisa superior passando pelas cerejeiras */}
      <svg
        className="amb-wind-wisp amb-wind-1"
        viewBox="0 0 360 64"
        fill="none"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="windGrad1" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F2EEE8" stopOpacity="0" />
            <stop offset="35%" stopColor="#D18B9D" stopOpacity="0.34" />
            <stop offset="72%" stopColor="#F2EEE8" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#F2EEE8" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          className="amb-wind-path"
          d="M8 38 C 74 16, 138 52, 214 26 C 266 8, 308 18, 348 28"
          stroke="url(#windGrad1)"
          strokeWidth="1.35"
          strokeLinecap="round"
        />
        <path
          className="amb-wind-path amb-wind-sub"
          d="M64 46 C 122 30, 174 56, 244 36 C 276 27, 304 32, 326 38"
          stroke="url(#windGrad1)"
          strokeWidth="0.85"
          strokeLinecap="round"
        />
      </svg>

      {/* Traço de vento 2 — corrente suave na lateral direita */}
      <svg
        className="amb-wind-wisp amb-wind-2"
        viewBox="0 0 340 60"
        fill="none"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="windGrad2" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#D18B9D" stopOpacity="0" />
            <stop offset="40%" stopColor="#F2EEE8" stopOpacity="0.32" />
            <stop offset="75%" stopColor="#D18B9D" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#D18B9D" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          className="amb-wind-path"
          d="M14 24 C 82 48, 152 10, 224 34 C 266 48, 298 32, 330 20"
          stroke="url(#windGrad2)"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>

      {/* Traço de vento 3 — névoa baixa cruzando perto do portão Torii */}
      <svg
        className="amb-wind-wisp amb-wind-3"
        viewBox="0 0 380 56"
        fill="none"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="windGrad3" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F2EEE8" stopOpacity="0" />
            <stop offset="30%" stopColor="#C62838" stopOpacity="0.28" />
            <stop offset="68%" stopColor="#D18B9D" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#F2EEE8" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          className="amb-wind-path"
          d="M10 34 C 92 14, 176 46, 264 22 C 304 12, 340 20, 370 30"
          stroke="url(#windGrad3)"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
