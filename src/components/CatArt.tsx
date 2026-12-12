import React from "react";

export function CatArt() {
  return (
    <svg viewBox="0 0 240 200" xmlns="http://www.w3.org/2000/svg">
      <path
        className="tail"
        d="M62 128c-34 4-52-18-44-52"
        fill="none"
        stroke="#ef8f3f"
        strokeWidth="14"
        strokeLinecap="round"
      />

      <g className="leg leg-far leg-left">
        <rect x="70" y="128" width="16" height="44" rx="8" fill="#d97f35" />
        <ellipse cx="78" cy="176" rx="14" ry="7" fill="#d97f35" />
      </g>
      <g className="leg leg-far leg-right">
        <rect x="140" y="128" width="16" height="44" rx="8" fill="#d97f35" />
        <ellipse cx="148" cy="176" rx="14" ry="7" fill="#d97f35" />
      </g>

      <ellipse cx="120" cy="112" rx="72" ry="44" fill="#ffb46b" />
      <ellipse cx="138" cy="130" rx="48" ry="26" fill="#ffe0bd" />

      <g className="leg leg-near leg-left">
        <rect x="86" y="136" width="20" height="46" rx="10" fill="#ffb46b" />
        <ellipse cx="96" cy="186" rx="16" ry="8" fill="#ffb46b" />
      </g>
      <g className="leg leg-near leg-right">
        <rect x="158" y="136" width="20" height="46" rx="10" fill="#ffb46b" />
        <ellipse cx="168" cy="186" rx="16" ry="8" fill="#ffb46b" />
      </g>

      <g className="head">
        <path className="ear ear-left" d="M176 58 164 18 206 44Z" fill="#ffb46b" />
        <path d="M180 54 172 32 200 46Z" fill="#ff9db0" />
        <ellipse cx="190" cy="86" rx="42" ry="40" fill="#ffb46b" />
        <ellipse cx="214" cy="100" rx="18" ry="15" fill="#ffe0bd" />

        <g className="eye eye-left">
          <circle cx="202" cy="78" r="12" fill="#ffffff" />
          <circle className="pupil" cx="204" cy="78" r="6.5" fill="#2b1a12" />
          <circle cx="201" cy="75" r="2.2" fill="#ffffff" />
        </g>

        <path d="M230 94l9 4-9 6z" fill="#ff7b93" />
        <path
          d="M232 106c-6 4-12 2-16-2"
          fill="none"
          stroke="#2b1a12"
          strokeWidth="3"
          strokeLinecap="round"
        />

        <g stroke="#2b1a12" strokeWidth="2.4" strokeLinecap="round" opacity=".4">
          <path d="M226 96 238 90M226 102 238 104M226 108 236 114" />
        </g>
      </g>
    </svg>
  );
}