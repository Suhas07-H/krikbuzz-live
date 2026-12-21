function Tower({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path fill="#142f32" d="M-3 0h6l6 207h-18Z" />
      <path stroke="#578274" strokeWidth="2" d="M-4 0l-4 207" />
      <g transform="rotate(-9)">
        <rect x="-37" y="-16" width="74" height="32" fill="#102f30" rx="3" />
        <rect x="-34" y="-14" width="68" height="28" fill="url(#lamps)" />
        <ellipse rx="120" ry="90" fill="url(#glow)" />
      </g>
    </g>
  );
}
export function Stadium() {
  return (
    <svg
      className="stadium"
      viewBox="0 0 720 340"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#062b30" />
          <stop offset=".58" stopColor="#208879" />
          <stop offset="1" stopColor="#cced85" />
        </linearGradient>
        <radialGradient id="glow">
          <stop stopColor="#ffffbb" stopOpacity=".95" />
          <stop offset=".31" stopColor="#e7ffaf" stopOpacity=".36" />
          <stop offset="1" stopColor="#e9ffd7" stopOpacity="0" />
        </radialGradient>
        <pattern id="lamps" width="7" height="7" patternUnits="userSpaceOnUse">
          <circle cx="3.5" cy="3.5" r="3" fill="#fffff0" />
        </pattern>
        <pattern id="fans" width="53" height="19" patternUnits="userSpaceOnUse">
          {Array.from({ length: 41 }, (_, i) => (
            <circle
              key={i}
              cx={(i * 37) % 53}
              cy={(i * i * 3 + i) % 19}
              r={i % 3 === 1 ? 1.2 : 0.7}
              fill={["#bdd8a2", "#328c83", "#ffda8b", "#79b4b7", "#fff"][i % 5]}
            />
          ))}
        </pattern>
        <pattern
          id="grass"
          width="90"
          height="50"
          patternTransform="skewX(-50)"
          patternUnits="userSpaceOnUse"
        >
          <rect width="45" height="50" fill="#8ac954" />
        </pattern>
      </defs>
      <rect width="720" height="340" fill="url(#sky)" />
      {Array.from({ length: 60 }, (_, i) => (
        <circle
          key={i}
          cx={(i * 173) % 720}
          cy={(i * i * 7) % 157}
          r=".8"
          fill="#fff"
          opacity=".6"
        />
      ))}
      <path
        d="M310 206l410-97v20zm-18-23L720 45v9z"
        fill="#9eefc2"
        opacity=".09"
      />
      <Tower x={335} y={122} scale={0.63} />
      <Tower x={591} y={63} scale={1.12} />
      <path fill="#0a3938" d="M0 157Q390 260 720 137V340H0Z" />
      <path fill="url(#fans)" d="M0 171Q390 274 720 154V308H0Z" />
      {[0, 41, 78].map((d) => (
        <g key={d} transform={`translate(0 ${d})`}>
          <path
            d="M0 157Q390 260 720 137"
            stroke="#06252b"
            strokeWidth="15"
            fill="none"
          />
          <path
            d="M0 157Q390 260 720 137"
            stroke={d === 41 ? "#8cf3b4" : "#f2f7cd"}
            strokeWidth="3"
            fill="none"
            strokeDasharray={d === 41 ? "46 6" : "4 3"}
          />
        </g>
      ))}
      <path
        d="M380 222Q563 204 720 111L720 131Q562 213 380 222"
        fill="#122e32"
      />
      <path
        d="M380 222Q563 204 720 111"
        fill="none"
        stroke="#96c7a2"
        strokeWidth="3"
      />
      <ellipse
        cx="305"
        cy="379"
        rx="485"
        ry="100"
        fill="#70b647"
        stroke="#edffcc"
        strokeWidth="4"
      />
      <ellipse cx="305" cy="379" rx="485" ry="100" fill="url(#grass)" />
      <path d="M227 330l50-27h73l31 27Z" fill="#d4bd7c" />
      {[280, 345, 399, 485, 592].map((x, i) => (
        <g
          key={x}
          transform={`translate(${x} ${[304, 326, 295, 315, 310][i]})`}
        >
          <ellipse rx="7" ry="1.5" opacity=".24" />
          <circle cy="-13" r="2.5" fill="#143936" />
          <path
            d="M-2 0l1-9h2l2 9"
            stroke={i < 2 ? "#184389" : "#83501c"}
            strokeWidth="2"
            fill="none"
          />
          <path
            d="M0-5v-6"
            stroke={i < 2 ? "#41a5fe" : "#ffdf47"}
            strokeWidth="6"
          />
        </g>
      ))}
    </svg>
  );
}
