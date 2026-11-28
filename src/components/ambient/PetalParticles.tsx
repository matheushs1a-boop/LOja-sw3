import type { CSSProperties } from "react";

interface PetalSpec {
  id: number;
  left: string;
  size: number;
  duration: number;
  delay: number;
  drift: string;
  opacity: number;
  blur: number;
  color: string;
  mobile?: boolean;
}

const PETALS: PetalSpec[] = [
  { id: 1, left: "6%", size: 13, duration: 19, delay: -3, drift: "72px", opacity: 0.72, blur: 0, color: "#C62838", mobile: true },
  { id: 2, left: "14%", size: 9, duration: 24, delay: -11, drift: "-48px", opacity: 0.42, blur: 1.4, color: "#B84C65" },
  { id: 3, left: "23%", size: 11, duration: 21, delay: -7, drift: "58px", opacity: 0.58, blur: 0.4, color: "#D18B9D", mobile: true },
  { id: 4, left: "34%", size: 8, duration: 28, delay: -18, drift: "42px", opacity: 0.34, blur: 1.8, color: "#8C2232" },
  { id: 5, left: "47%", size: 10, duration: 23, delay: -5, drift: "-54px", opacity: 0.46, blur: 0.8, color: "#B84C65" },
  { id: 6, left: "59%", size: 12, duration: 20, delay: -14, drift: "64px", opacity: 0.56, blur: 0.3, color: "#C62838", mobile: true },
  { id: 7, left: "69%", size: 9, duration: 26, delay: -9, drift: "-44px", opacity: 0.38, blur: 1.5, color: "#D18B9D" },
  { id: 8, left: "78%", size: 14, duration: 18, delay: -2, drift: "-66px", opacity: 0.74, blur: 0, color: "#C62838", mobile: true },
  { id: 9, left: "86%", size: 10, duration: 22, delay: -16, drift: "-52px", opacity: 0.54, blur: 0.5, color: "#B84C65", mobile: true },
  { id: 10, left: "93%", size: 13, duration: 17, delay: -8, drift: "-74px", opacity: 0.68, blur: 0, color: "#D18B9D", mobile: true },
  { id: 11, left: "19%", size: 8, duration: 27, delay: -21, drift: "38px", opacity: 0.32, blur: 1.8, color: "#781A2A" },
  { id: 12, left: "83%", size: 9, duration: 25, delay: -12, drift: "-46px", opacity: 0.4, blur: 1.2, color: "#9C2E43" },
];

export function PetalParticles() {
  return (
    <div className="amb-layer amb-petals" aria-hidden="true">
      {PETALS.map((p) => (
        <span
          key={p.id}
          className={`amb-petal${p.mobile ? " amb-petal-m" : ""}`}
          style={
            {
              left: p.left,
              width: `${p.size}px`,
              height: `${Math.round(p.size * 0.68)}px`,
              "--dur": `${p.duration}s`,
              "--del": `${p.delay}s`,
              "--drift": p.drift,
              "--op": p.opacity,
              "--blur": `${p.blur}px`,
              "--pc": p.color,
            } as CSSProperties
          }
        >
          <svg viewBox="0 0 24 16" fill="none" aria-hidden="true">
            <path
              d="M2 9.5C5.2 2.4 13.8 0.4 22 4.6C19.6 11.4 12.6 15.8 5.4 13.6C7.2 11.8 7.4 10.2 5.4 9.6C4 9.2 3 9.3 2 9.5Z"
              fill="currentColor"
            />
          </svg>
        </span>
      ))}
    </div>
  );
}
