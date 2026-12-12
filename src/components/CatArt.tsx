import React from "react";

export function CatArt() {
  return (
    <svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
      <path
        className="tail"
        d="M72 150c-34 8-50-18-40-48"
        fill="none"
        stroke="#ef8f3f"
        strokeWidth="13"
        strokeLinecap="round"
      />

      <g className="leg leg-far leg-left">
        <rect x="70" y="145" width="20" height="38" rx="10" fill="#d97f35" />
        <ellipse cx="80" cy="188" rx="15" ry="8" fill="#d97f35" />
      </g>
      <g className="leg leg-far leg-right">
        <rect x="132" y="145" width="20" height="38" rx="10" fill="#d97f35" />
        <ellipse cx="142" cy="188" rx="15" ry="8" fill="#d97f35" />
      </g>

      <ellipse cx="105" cy="120" rx="68" ry="52" fill="#ffb46b" />
      <ellipse cx="105" cy="134" rx="42" ry="30" fill="#ffe0bd" />

      <g className="leg leg-near leg-left">
        <rect x="82" y="152" width="22" height="36" rx="11" fill="#ffb46b" />
        <ellipse cx="93" cy="191" rx="16" ry="8" fill="#ffb46b" />
      </g>
      <g className="leg leg-near leg-right">
        <rect x="124" y="152" width="22" height="36" rx="11" fill="#ffb46b" />
        <ellipse cx="135" cy="191" rx="16" ry="8" fill="#ffb46b" />
      </g>

      <g className="head">
        <path className="ear ear-left" d="M72 66 56 8 104 40Z" fill="#ffb46b" />
        <path className="ear ear-right" d="M148 62 166 6 128 38Z" fill="#ffb46b" />
        <path d="M78 58 70 22 98 44Z" fill="#ff9db0" />
        <path d="M144 56 154 24 128 42Z" fill="#ff9db0" />

        <circle cx="105" cy="88" r="52" fill="#ffb46b" />

        <g className="eye eye-left">
          <circle cx="82" cy="84" r="13" fill="#ffffff" />
          <circle className="pupil" cx="82" cy="84" r="6.5" fill="#2b1a12" />
          <circle cx="79" cy="81" r="2.2" fill="#ffffff" />
        </g>
        <g className="eye eye-right">
          <circle cx="128" cy="84" r="13" fill="#ffffff" />
          <circle className="pupil" cx="128" cy="84" r="6.5" fill="#2b1a12" />
          <circle cx="125" cy="81" r="2.2" fill="#ffffff" />
        </g>

        <path d="M99 104h12l-6 9z" fill="#ff7b93" />
        <path
          d="M105 113c-6 6-12 5-16 1M105 113c6 6 12 5 16 1"
          fill="none"
          stroke="#2b1a12"
          strokeWidth="3"
          strokeLinecap="round"
        />

        <g stroke="#2b1a12" strokeWidth="2.4" strokeLinecap="round" opacity=".4">
          <path d="M58 96 24 88M58 106 24 108M58 116 26 126" />
          <path d="M162 96 196 88M162 106 196 108M162 116 194 126" />
        </g>
      </g>
    </svg>
  );
}