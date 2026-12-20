import { statusLabel } from '../types';
import type { Presence } from '../types';

const PALETTE: readonly [string, string, string, string, string][] = [
  ['#8ed7f6', '#3d8fd2', '#fdcaa5', '#49322e', '#2363aa'],
  ['#ffd4ae', '#f39396', '#ffd1b2', '#432b3d', '#e64f5e'],
  ['#cef0a2', '#5dbe9d', '#edb28d', '#51362b', '#2d8b76'],
  ['#d9c3ff', '#9982ce', '#ffe0c0', '#99512e', '#8c5bbb'],
  ['#b7dcf6', '#6386b3', '#da956d', '#2d2732', '#364863'],
  ['#feebb3', '#efb94c', '#ffd7b1', '#633b29', '#2995ac'],
  ['#ffc7db', '#dd83af', '#f4baa1', '#3d2535', '#c84376'],
  ['#b9e9f7', '#67acd8', '#f4c39e', '#503c30', '#3a79a3'],
  ['#b4e9d1', '#7abc9c', '#dba27e', '#241d27', '#4b7467'],
];

export interface PresenceOrbProps {
  status: Presence;
}

export function PresenceOrb({ status }: PresenceOrbProps) {
  return (
    <p-presence>
      <span
        className={`orb ${status}`}
        title={statusLabel[status]}
        aria-label={statusLabel[status]}
      />
    </p-presence>
  );
}

export interface AvatarProps {
  pic: number;
  status?: Presence;
}

export function Avatar({ pic, status }: AvatarProps) {
  const [a, b, skin, hair, shirt] = PALETTE[pic] ?? PALETTE[0];
  const isLong = pic === 1 || pic === 3 || pic === 6 || pic === 8;

  return (
    <p-avatar>
      <svg
        viewBox="0 0 120 120"
        aria-hidden="true"
        style={{ background: `linear-gradient(150deg,${a},${b})` }}
      >
        <g fill="white" opacity=".17">
          <circle cx="18" cy="12" r="40" />
          <circle cx="103" cy="100" r="40" />
          <circle cx="95" cy="20" r="6" />
        </g>
        <path
          d="M11 35h10m-5-5v10m80 20h9m-4-4v8"
          stroke="white"
          strokeWidth="2"
          opacity=".7"
        />
        {isLong && (
          <path
            d="M20 92Q15 75 21 43Q22 8 61 8Q100 9 100 50L104 94Q81 107 60 100Q35 105 20 92"
            fill={hair}
          />
        )}
        <path
          d="M11 122Q13 99 39 91L51 87H69L82 92Q108 98 109 122Z"
          fill={shirt}
        />
        <path
          d="M44 91Q60 112 76 91"
          fill="none"
          stroke="white"
          strokeWidth="5"
        />
        <g fill={skin}>
          <path d="M49 76V92Q60 103 71 92V76Z" />
          <ellipse cx="28" cy="58" rx="7" ry="10" />
          <ellipse cx="92" cy="58" rx="7" ry="10" />
          <path d="M28 45Q27 15 60 15Q94 15 92 48L90 63Q87 84 62 89Q39 88 31 68Z" />
        </g>
        <path
          fill={hair}
          d={
            isLong
              ? 'M23 60Q14 17 47 10Q72 1 92 22Q103 35 96 65L89 57Q83 29 70 26Q52 43 31 44L30 61Z'
              : 'M26 55Q18 33 25 22L19 18Q31 16 38 11L35 5Q54 10 68 6Q91 4 96 24L102 22Q95 31 95 48L90 56L85 36Q67 37 51 28Q43 39 32 40L30 56Z'
          }
        />
        <path
          d="M38 47Q45 43 51 47M69 47Q76 43 82 47"
          fill="none"
          stroke={hair}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <g fill="#302632">
          <ellipse cx="45" cy="56" rx="3.5" ry="5.3" />
          <ellipse cx="75" cy="56" rx="3.5" ry="5.3" />
        </g>
        <circle cx="46" cy="54" r="1.3" fill="white" />
        <circle cx="76" cy="54" r="1.3" fill="white" />
        <g fill="#ea796e" opacity=".35">
          <ellipse cx="37" cy="65" rx="6.5" ry="3.5" />
          <ellipse cx="83" cy="65" rx="6.5" ry="3.5" />
        </g>
        <path
          d="M50 71Q60 76 70 71Q67 81 60 81T50 71"
          fill="#883e3d"
        />
        <path
          d="M52 72Q60 75 68 72L66 75Q60 77 54 75"
          fill="white"
        />
        {(pic === 0 || pic === 4) && (
          <g fill="none" stroke="#34445d" strokeWidth="2.6">
            <rect x="32" y="48" width="24" height="17" rx="6" />
            <rect x="64" y="48" width="24" height="17" rx="6" />
            <path d="M56 54Q60 52 64 54M31 52 26 49M89 52 94 49" />
          </g>
        )}
        {pic === 1 && (
          <>
            <path
              d="M19 55Q16 7 60 6Q104 7 101 55"
              fill="none"
              stroke="#e24b62"
              strokeWidth="6"
            />
            <g fill="#ea5069" stroke="#a9364f" strokeWidth="1.5">
              <rect x="14" y="47" width="14" height="25" rx="7" />
              <rect x="92" y="47" width="14" height="25" rx="7" />
            </g>
            <path d="M18 53v12M96 53v12" stroke="#ffafaa" strokeWidth="3" />
          </>
        )}
        {pic === 0 && (
          <path
            d="M46 105v12M74 105v12"
            stroke="white"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        )}
      </svg>
      {status && <PresenceOrb status={status} />}
    </p-avatar>
  );
}
