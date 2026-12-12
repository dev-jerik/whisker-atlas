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
        <path className="ear ear-left" d="M122 52 110 10 156 38Z" fill="#ffb46b" />
        <path className="ear ear-right" d="M198 48 212 12 170 40Z" fill="#ffb46b" />
        <path d="M126 48 118 26 150 42Z" fill="#ff9db0" />
        <path d="M194 44 202 22 176 40Z" fill="#ff9db0" />
        <ellipse cx="160" cy="78" rx="50" ry="48" fill="#ffb46b" />
        <ellipse cx="160" cy="98" rx="30" ry="21" fill="#ffe0bd" />

        <g className="eye eye-left">
          <circle cx="142" cy="76" r="13" fill="#ffffff" />
          <circle className="pupil" cx="144" cy="76" r="7" fill="#2b1a12" />
          <circle cx="141" cy="73" r="2.4" fill="#ffffff" />
        </g>
        <g className="eye eye-right">
          <circle cx="178" cy="76" r="13" fill="#ffffff" />
          <circle className="pupil" cx="180" cy="76" r="7" fill="#2b1a12" />
          <circle cx="177" cy="73" r="2.4" fill="#ffffff" />
        </g>

        <path d="M146 90h28l-14 12z" fill="#ff7b93" />
        <path
          d="M160 102c-9 7-19 5-24-3M160 102c9 7 19 5 24-3"
          fill="none"
          stroke="#2b1a12"
          strokeWidth="3"
          strokeLinecap="round"
        />

        <g stroke="#2b1a12" strokeWidth="2.4" strokeLinecap="round" opacity=".4">
          <path d="M134 92 112 86M134 100 112 102M186 92 208 86M186 100 208 102" />
        </g>
      </g>
    </svg>
  );
}