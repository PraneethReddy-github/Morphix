export function Logo({ size = 24 }: { size?: number }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="logoGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#E8823C" />
          <stop offset="1" stopColor="#D2691E" />
        </linearGradient>
      </defs>
      <rect x="16" y="16" width="480" height="480" rx="116" fill="#17171e" stroke="#2a2a36" strokeWidth="6" />
      <path
        d="M 150 366 L 150 150 L 256 286 L 362 150 L 362 366"
        fill="none"
        stroke="url(#logoGrad)"
        strokeWidth="46"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="256" cy="286" r="20" fill="#D2691E" />
    </svg>
  )
}
