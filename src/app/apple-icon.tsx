import { ImageResponse } from 'next/og';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#faf6f1',
        }}
      >
        <svg viewBox="0 0 64 64" width="136" height="136">
          <path
            d="M35.84 0 A28.16 37.12 0 0 1 64 37.12 A39.68 26.88 0 0 1 24.32 64 A24.32 35.84 0 0 1 0 28.16 A35.84 28.16 0 0 1 35.84 0 Z"
            fill="#5c4033"
          />
          <g
            transform="translate(14, 14) scale(1.5)"
            fill="none"
            stroke="#faf6f1"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M11 20a10 10 0 0 0 10-10 25.9 25.9 0 0 0-1.04-7.281 1 1 0 0 0-1.755-.325C15.833 5.5 13 5.5 9.8 6.1A7 7 0 0 0 11 20" />
            <path d="M2 21a5 5 0 0 1 2.911-4.544C7.613 15.212 8.351 15.24 11 13" />
          </g>
        </svg>
      </div>
    ),
    { ...size }
  );
}
