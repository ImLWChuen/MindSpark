import type { ReactNode } from 'react';

/**
 * Original MindSpark cartoon picture set.
 *
 * One drawing style is shared by answer cards, question pictures, the how-to-play
 * tutorial, activity covers and the educator preview: chunky outline, flat bright
 * colour and a small friendly face on food, animals, toys and vehicles. Shapes,
 * money, clocks and tools stay face-free because their exact form is the thing
 * being taught.
 */

const INK = '#3A2E4D';

function Face({
  x = 50,
  y = 54,
  s = 1,
  cheeks = '#FF8FA3',
}: {
  x?: number;
  y?: number;
  s?: number;
  cheeks?: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} stroke="none">
      <circle cx="-10" cy="0" r="4.2" fill={INK} />
      <circle cx="10" cy="0" r="4.2" fill={INK} />
      <circle cx="-8.6" cy="-1.5" r="1.5" fill="#FFFFFF" />
      <circle cx="11.4" cy="-1.5" r="1.5" fill="#FFFFFF" />
      <ellipse cx="-17" cy="6.5" rx="4" ry="2.6" fill={cheeks} opacity="0.75" />
      <ellipse cx="17" cy="6.5" rx="4" ry="2.6" fill={cheeks} opacity="0.75" />
      <path
        d="M-5.5 5.5C-3 10 3 10 5.5 5.5"
        stroke={INK}
        strokeWidth="2.8"
        strokeLinecap="round"
        fill="none"
      />
    </g>
  );
}

function Wheel({ x, y, r = 9 }: { x: number; y: number; r?: number }) {
  return (
    <>
      <circle cx={x} cy={y} r={r} fill="#4B5563" />
      <circle cx={x} cy={y} r={r * 0.36} fill="#F3F4F6" stroke="none" />
    </>
  );
}

function MoodHead({ fill, children }: { fill: string; children: ReactNode }) {
  return (
    <>
      <circle cx="50" cy="51" r="38" fill={fill} />
      <ellipse
        cx="37"
        cy="25"
        rx="11"
        ry="5"
        fill="#FFFFFF"
        opacity="0.45"
        stroke="none"
        transform="rotate(-22 37 25)"
      />
      {children}
    </>
  );
}

type Draw = (color?: string) => ReactNode;

const DRAWINGS = {
  /* ---------- Food ---------- */
  apple: () => (
    <>
      <path
        d="M50 35C39 25 14 29 14 55C14 78 34 92 50 86C66 92 86 78 86 55C86 29 61 25 50 35Z"
        fill="#FF4D5E"
      />
      <path d="M50 35C50 27 52 21 56 15" fill="none" />
      <path d="M55 24C58 11 71 8 81 13C77 26 66 31 55 24Z" fill="#5CCB5F" />
      <ellipse
        cx="28"
        cy="46"
        rx="4.5"
        ry="8"
        fill="#FFFFFF"
        opacity="0.55"
        stroke="none"
        transform="rotate(20 28 46)"
      />
      <Face y={60} cheeks="#B91C3C" />
    </>
  ),
  banana: () => (
    <>
      <path
        d="M73 13C77 11 82 13 82 17C92 48 72 88 30 88C20 88 12 82 13 76C14 71 20 72 26 72C50 71 66 48 70 21C70 17 70 15 73 13Z"
        fill="#FFD93B"
      />
      <path d="M73 13C77 11 82 13 82 17L71 20C70 17 70 15 73 13Z" fill="#8B5E34" />
      <path d="M24 80C50 81 70 62 75 34" fill="none" stroke="#E0A800" />
      <Face x={60} y={62} s={0.72} />
    </>
  ),
  strawberry: () => (
    <>
      <path
        d="M50 92C31 84 15 60 17 42C19 28 36 26 50 32C64 26 81 28 83 42C85 60 69 84 50 92Z"
        fill="#FF4F6D"
      />
      <path
        d="M50 34C42 40 31 40 25 32C33 28 38 24 42 25C42 18 46 13 50 10C54 13 58 18 58 25C62 24 67 28 75 32C69 40 58 40 50 34Z"
        fill="#5CCB5F"
      />
      <g fill="#FFE27A" stroke="none">
        <ellipse cx="27" cy="50" rx="2" ry="3" />
        <ellipse cx="73" cy="50" rx="2" ry="3" />
        <ellipse cx="40" cy="76" rx="2" ry="3" />
        <ellipse cx="60" cy="76" rx="2" ry="3" />
        <ellipse cx="50" cy="84" rx="2" ry="3" />
        <ellipse cx="50" cy="46" rx="2" ry="3" />
      </g>
      <Face y={58} cheeks="#C2183E" />
    </>
  ),
  lemon: () => (
    <>
      <path
        d="M10 60C16 58 17 30 47 27C68 25 78 38 82 44C86 47 92 45 92 49C92 54 86 55 84 60C80 78 62 87 43 84C26 82 20 72 17 67C14 65 9 64 10 60Z"
        fill="#FFE03D"
      />
      <path d="M47 27C46 15 56 9 68 12C67 23 58 29 47 27Z" fill="#5CCB5F" />
      <Face x={50} y={56} />
    </>
  ),
  orange: () => (
    <>
      <circle cx="50" cy="56" r="35" fill="#FF9B2F" />
      <path d="M50 23C52 11 64 7 76 12C73 24 62 29 50 23Z" fill="#5CCB5F" />
      <path d="M46 20L50 25L54 20" fill="none" />
      <g fill="#E57A0C" stroke="none">
        <circle cx="29" cy="42" r="1.8" />
        <circle cx="70" cy="40" r="1.8" />
        <circle cx="33" cy="76" r="1.8" />
        <circle cx="66" cy="78" r="1.8" />
        <circle cx="50" cy="83" r="1.8" />
      </g>
      <Face y={57} />
    </>
  ),
  grapes: () => (
    <>
      <path d="M50 26V12" fill="none" />
      <path d="M52 20C58 8 72 8 78 14C74 26 62 28 52 20Z" fill="#5CCB5F" />
      <g fill="#A067F0">
        <circle cx="28" cy="37" r="13" />
        <circle cx="72" cy="37" r="13" />
        <circle cx="38" cy="78" r="12" />
        <circle cx="62" cy="78" r="12" />
        <circle cx="25" cy="58" r="12" />
        <circle cx="75" cy="58" r="12" />
        <circle cx="50" cy="35" r="13" />
      </g>
      <circle cx="50" cy="58" r="20" fill="#B682FA" />
      <Face y={57} s={0.72} />
    </>
  ),
  watermelon: () => (
    <>
      <path d="M8 38H92C92 66 74 88 50 88C26 88 8 66 8 38Z" fill="#3FAE55" />
      <path d="M16 38H84C84 61 69 79 50 79C31 79 16 61 16 38Z" fill="#E9FBD9" stroke="none" />
      <path d="M21 38H79C79 58 66 73 50 73C34 73 21 58 21 38Z" fill="#FF5C73" stroke="none" />
      <path d="M8 38H92" />
      <g fill={INK} stroke="none">
        <ellipse cx="30" cy="46" rx="2" ry="3.2" />
        <ellipse cx="70" cy="46" rx="2" ry="3.2" />
        <ellipse cx="50" cy="44" rx="2" ry="3.2" />
      </g>
      <Face y={56} s={0.8} cheeks="#C2183E" />
    </>
  ),
  mango: () => (
    <>
      <path
        d="M58 22C82 22 92 44 84 64C76 84 50 92 30 84C12 76 10 58 20 46C31 33 38 22 58 22Z"
        fill="#FFB02E"
      />
      <path
        d="M58 22C82 22 92 44 84 64C82 68 80 72 77 75C78 50 72 34 50 23C53 22 55 22 58 22Z"
        fill="#FF7A45"
        stroke="none"
        opacity="0.75"
      />
      <path
        d="M58 22C82 22 92 44 84 64C76 84 50 92 30 84C12 76 10 58 20 46C31 33 38 22 58 22Z"
        fill="none"
      />
      <path d="M58 22C57 12 66 6 78 9C77 20 69 26 58 22Z" fill="#5CCB5F" />
      <Face x={47} y={60} />
    </>
  ),
  brinjal: () => (
    <>
      <path
        d="M60 28C76 32 84 46 78 62C70 84 44 94 28 86C12 77 14 58 30 50C42 44 46 30 60 28Z"
        fill="#7E3FC4"
      />
      <path
        d="M48 34C52 24 60 20 66 21L74 10L80 14L74 25C80 30 82 38 80 44C74 38 70 40 66 44C64 36 56 34 48 34Z"
        fill="#5CCB5F"
      />
      <ellipse
        cx="27"
        cy="62"
        rx="4"
        ry="8"
        fill="#FFFFFF"
        opacity="0.45"
        stroke="none"
        transform="rotate(35 27 62)"
      />
      <Face x={51} y={65} s={0.9} />
    </>
  ),
  tomato: () => (
    <>
      <ellipse cx="50" cy="58" rx="38" ry="32" fill="#FF5344" />
      <path
        d="M50 34C44 38 34 40 27 36C34 32 38 27 44 28L50 16L56 28C62 27 66 32 73 36C66 40 56 38 50 34Z"
        fill="#5CCB5F"
      />
      <Face y={60} cheeks="#B91C1C" />
    </>
  ),
  cookie: () => (
    <>
      <circle cx="50" cy="51" r="37" fill="#E3A862" />
      <g fill="#7A4A25" stroke="none">
        <circle cx="29" cy="35" r="5" />
        <circle cx="66" cy="28" r="4.5" />
        <circle cx="75" cy="66" r="5" />
        <circle cx="35" cy="75" r="5" />
        <circle cx="49" cy="27" r="3" />
        <circle cx="56" cy="78" r="3.5" />
      </g>
      <Face y={51} />
    </>
  ),
  cake: () => (
    <>
      <path
        d="M14 52C14 42 24 38 50 38C76 38 86 42 86 52V82C86 87 82 88 78 88H22C18 88 14 87 14 82Z"
        fill="#FFC1D9"
      />
      <path
        d="M14 52C14 42 24 38 50 38C76 38 86 42 86 52C86 62 76 62 74 54C72 64 60 64 58 55C56 65 44 65 42 55C40 64 28 64 26 54C24 62 14 62 14 52Z"
        fill="#FFFFFF"
      />
      <rect x="46" y="20" width="8" height="19" rx="2" fill="#6EC6FF" />
      <path d="M50 6C55 12 55 18 50 19C45 18 45 12 50 6Z" fill="#FFC53D" />
      <Face y={72} s={0.8} />
    </>
  ),
  plate: () => (
    <>
      <circle cx="50" cy="50" r="31" fill="#FFFFFF" />
      <circle cx="50" cy="50" r="20" fill="#DDF3FF" />
      <path d="M9 22V38C9 43 17 43 17 38V22M13 22V80" fill="none" />
      <path d="M88 80V22C82 26 81 44 84 52H88" fill="#D8DEE9" />
    </>
  ),
  bowl: () => (
    <>
      <path
        d="M36 28C31 21 41 18 36 10M52 28C47 21 57 18 52 10M68 28C63 21 73 18 68 10"
        fill="none"
        stroke="#9CA3AF"
      />
      <ellipse cx="50" cy="42" rx="40" ry="9" fill="#FFB454" />
      <path
        d="M10 42C10 70 26 86 50 86C74 86 90 70 90 42C90 47 72 51 50 51C28 51 10 47 10 42Z"
        fill="#6EC6FF"
      />
      <Face y={65} s={0.85} />
    </>
  ),
  cup: () => (
    <>
      <path d="M60 32L68 9H80" fill="none" stroke="#FF5C73" strokeWidth="6" />
      <path d="M22 34H78L71 84C70 88 68 90 64 90H36C32 90 30 88 29 84Z" fill="#6EC6FF" />
      <rect x="17" y="27" width="66" height="11" rx="5.5" fill="#FFFFFF" />
      <Face y={60} s={0.95} />
    </>
  ),
  water: () => (
    <>
      <path
        d="M50 8C66 30 80 46 80 62C80 80 67 91 50 91C33 91 20 80 20 62C20 46 34 30 50 8Z"
        fill="#4DB8FF"
      />
      <path
        d="M31 62C31 54 35 48 39 42"
        stroke="#FFFFFF"
        strokeWidth="5"
        opacity="0.7"
        fill="none"
      />
      <Face y={65} cheeks="#FF9FB2" />
    </>
  ),
  bottle: () => (
    <>
      <rect x="38" y="8" width="24" height="14" rx="4" fill="#FF7A59" />
      <path
        d="M40 22H60V30C70 34 74 40 74 50V84C74 89 71 92 66 92H34C29 92 26 89 26 84V50C26 40 30 34 40 30Z"
        fill="#BDE9FF"
      />
      <path
        d="M26 58C36 53 44 63 54 58C62 54 68 56 74 58V84C74 89 71 92 66 92H34C29 92 26 89 26 84Z"
        fill="#4DB8FF"
      />
      <Face y={70} s={0.85} />
    </>
  ),

  /* ---------- Animals ---------- */
  cat: () => (
    <>
      <path
        d="M18 46L17 14C17 11 20 10 22 12L38 25H62L78 12C80 10 83 11 83 14L82 46C88 70 72 88 50 88C28 88 12 70 18 46Z"
        fill="#FFA63D"
      />
      <path d="M24 32L24 21L33 28ZM76 32L76 21L67 28Z" fill="#FFC9D6" stroke="none" />
      <path d="M50 26V37M41 27L43 35M59 27L57 35" stroke="#D9741A" fill="none" />
      <ellipse cx="50" cy="66" rx="17" ry="12" fill="#FFF1DC" stroke="none" />
      <circle cx="33" cy="52" r="5" fill={INK} stroke="none" />
      <circle cx="67" cy="52" r="5" fill={INK} stroke="none" />
      <circle cx="34.7" cy="50.2" r="1.8" fill="#FFFFFF" stroke="none" />
      <circle cx="68.7" cy="50.2" r="1.8" fill="#FFFFFF" stroke="none" />
      <path d="M46 59H54L50 64Z" fill="#FF7A94" strokeWidth="2" />
      <path
        d="M50 64V67M50 67C47 72 41 72 39 69M50 67C53 72 59 72 61 69"
        fill="none"
        strokeWidth="2.6"
      />
      <path d="M8 58L23 61M9 71L24 68M92 58L77 61M91 71L76 68" fill="none" strokeWidth="2.4" />
    </>
  ),
  dog: () => (
    <>
      <path
        d="M50 16C74 16 82 32 82 52C82 76 68 88 50 88C32 88 18 76 18 52C18 32 26 16 50 16Z"
        fill="#E7B07A"
      />
      <path d="M26 21C12 18 5 32 7 48C8 60 19 63 23 53C26 44 24 32 30 24Z" fill="#9A5B2E" />
      <path d="M74 21C88 18 95 32 93 48C92 60 81 63 77 53C74 44 76 32 70 24Z" fill="#9A5B2E" />
      <ellipse cx="50" cy="66" rx="19" ry="15" fill="#FFF1DC" stroke="none" />
      <path d="M44 72H56V80C56 88 44 88 44 80Z" fill="#FF7A94" />
      <circle cx="35" cy="47" r="5" fill={INK} stroke="none" />
      <circle cx="65" cy="47" r="5" fill={INK} stroke="none" />
      <circle cx="36.7" cy="45.2" r="1.8" fill="#FFFFFF" stroke="none" />
      <circle cx="66.7" cy="45.2" r="1.8" fill="#FFFFFF" stroke="none" />
      <ellipse cx="50" cy="58" rx="7" ry="5" fill={INK} stroke="none" />
      <path d="M50 63V69M50 69C45 75 38 73 36 69M50 69C55 75 62 73 64 69" fill="none" />
    </>
  ),
  duck: () => (
    <>
      <path
        d="M8 56C16 58 22 56 28 52C36 48 42 50 46 50C38 42 38 14 62 14C80 14 86 30 82 42C80 48 78 50 80 56C84 74 68 88 44 88C20 88 8 76 8 56Z"
        fill="#FFD93B"
      />
      <path d="M81 28C88 26 95 28 96 33C95 40 86 41 80 40Z" fill="#FF9B2F" />
      <path d="M30 62C38 58 52 58 58 62C56 74 38 78 30 62Z" fill="#FFC21A" />
      <circle cx="67" cy="30" r="4.6" fill={INK} stroke="none" />
      <circle cx="68.6" cy="28.4" r="1.7" fill="#FFFFFF" stroke="none" />
      <ellipse cx="63" cy="40" rx="4.4" ry="2.8" fill="#FF8FA3" opacity="0.8" stroke="none" />
    </>
  ),
  fish: () => (
    <>
      <path
        d="M26 50L8 30C5 27 8 24 11 25L32 34ZM26 50L8 70C5 73 8 76 11 75L32 66Z"
        fill="#FF8A3D"
      />
      <path d="M46 26C50 14 64 12 72 18L66 30Z" fill="#FF8A3D" />
      <path
        d="M22 50C32 28 50 22 64 24C82 27 94 40 94 50C94 60 82 73 64 76C50 78 32 72 22 50Z"
        fill="#35B9F1"
      />
      <path d="M44 28C52 40 52 60 44 72" fill="none" stroke="#FFFFFF" strokeWidth="6" />
      <path d="M54 54C60 52 66 56 66 62C60 66 54 62 54 54Z" fill="#FF8A3D" />
      <circle cx="75" cy="43" r="5" fill={INK} stroke="none" />
      <circle cx="76.8" cy="41.2" r="1.8" fill="#FFFFFF" stroke="none" />
      <path d="M76 58C80 61 85 60 88 57" fill="none" />
      <ellipse cx="68" cy="52" rx="4" ry="2.6" fill="#FF9FB2" stroke="none" />
    </>
  ),
  frog: () => (
    <>
      <circle cx="29" cy="27" r="15" fill="#6BD15F" />
      <circle cx="71" cy="27" r="15" fill="#6BD15F" />
      <path
        d="M50 28C80 28 92 44 92 58C92 78 74 88 50 88C26 88 8 78 8 58C8 44 20 28 50 28Z"
        fill="#6BD15F"
      />
      <path d="M22 33C24 28 28 27 32 29M78 33C76 28 72 27 68 29" stroke="none" fill="none" />
      <circle cx="29" cy="27" r="8.5" fill="#FFFFFF" />
      <circle cx="71" cy="27" r="8.5" fill="#FFFFFF" />
      <circle cx="30" cy="28" r="4.4" fill={INK} stroke="none" />
      <circle cx="70" cy="28" r="4.4" fill={INK} stroke="none" />
      <ellipse cx="50" cy="76" rx="24" ry="9" fill="#D7F7C6" stroke="none" />
      <path d="M26 56C36 68 64 68 74 56" fill="none" />
      <ellipse cx="20" cy="56" rx="5" ry="3.2" fill="#FF8FA3" stroke="none" />
      <ellipse cx="80" cy="56" rx="5" ry="3.2" fill="#FF8FA3" stroke="none" />
    </>
  ),
  bird: () => (
    <>
      <path d="M22 58L5 46C3 44 5 41 8 42L25 46Z" fill="#2F8FE0" />
      <path d="M40 86V94M58 86V94" />
      <circle cx="52" cy="53" r="34" fill="#5BB8FF" />
      <ellipse cx="60" cy="67" rx="19" ry="17" fill="#FFF1DC" stroke="none" />
      <path d="M24 52C36 48 48 54 48 64C40 74 24 70 24 52Z" fill="#2F8FE0" />
      <path d="M48 19C46 10 52 7 55 10C59 5 64 9 60 18Z" fill="#2F8FE0" />
      <path d="M84 44L97 50L84 57Z" fill="#FFB02E" />
      <circle cx="68" cy="43" r="5" fill={INK} stroke="none" />
      <circle cx="69.7" cy="41.2" r="1.8" fill="#FFFFFF" stroke="none" />
      <ellipse cx="60" cy="53" rx="4" ry="2.6" fill="#FF8FA3" stroke="none" />
    </>
  ),
  rabbit: () => (
    <>
      <path d="M36 40C22 34 22 6 32 5C43 4 45 26 44 38Z" fill="#FFFFFF" />
      <path d="M64 40C78 34 78 6 68 5C57 4 55 26 56 38Z" fill="#FFFFFF" />
      <path
        d="M35 32C29 26 29 13 33 12C38 12 39 24 39 32ZM65 32C71 26 71 13 67 12C62 12 61 24 61 32Z"
        fill="#FFB3C7"
        stroke="none"
      />
      <ellipse cx="50" cy="62" rx="33" ry="29" fill="#FFFFFF" />
      <circle cx="37" cy="58" r="5" fill={INK} stroke="none" />
      <circle cx="63" cy="58" r="5" fill={INK} stroke="none" />
      <circle cx="38.7" cy="56.2" r="1.8" fill="#FFFFFF" stroke="none" />
      <circle cx="64.7" cy="56.2" r="1.8" fill="#FFFFFF" stroke="none" />
      <ellipse cx="28" cy="69" rx="5" ry="3.2" fill="#FFB3C7" stroke="none" />
      <ellipse cx="72" cy="69" rx="5" ry="3.2" fill="#FFB3C7" stroke="none" />
      <path d="M46.5 65H53.5L50 69Z" fill="#FF7A94" strokeWidth="2" />
      <path
        d="M50 69V72M50 72C47 76 43 75 42 73M50 72C53 76 57 75 58 73"
        fill="none"
        strokeWidth="2.6"
      />
      <path d="M46.5 76H53.5V82H46.5Z" fill="#FFFFFF" strokeWidth="2" />
    </>
  ),
  whale: () => (
    <>
      <path
        d="M42 24C42 14 34 10 27 14M42 24C42 14 50 10 57 14M42 24V16"
        fill="none"
        stroke="#4DB8FF"
        strokeWidth="5"
      />
      <path
        d="M8 58C8 38 24 28 44 28C66 28 72 46 80 46C86 46 84 36 78 28C86 26 92 30 92 36C96 32 98 34 98 40C97 66 76 86 48 86C22 86 8 74 8 58Z"
        fill="#4C8DF5"
      />
      <path
        d="M9 64C22 72 44 72 60 70C54 82 38 84 28 81C17 78 11 72 9 64Z"
        fill="#DCEBFF"
        stroke="none"
      />
      <circle cx="28" cy="52" r="5" fill={INK} stroke="none" />
      <circle cx="29.7" cy="50.2" r="1.8" fill="#FFFFFF" stroke="none" />
      <path d="M12 62C17 66 23 66 28 63" fill="none" />
      <ellipse cx="38" cy="59" rx="4.4" ry="2.8" fill="#FF9FB2" stroke="none" />
      <path d="M52 66C58 64 66 68 66 76C58 78 52 74 52 66Z" fill="#3572D8" />
    </>
  ),
  paw: () => (
    <>
      <path
        d="M50 46C66 46 78 62 78 74C78 86 66 88 50 83C34 88 22 86 22 74C22 62 34 46 50 46Z"
        fill="#B07B4F"
      />
      <ellipse cx="18" cy="46" rx="9" ry="12" fill="#B07B4F" transform="rotate(-24 18 46)" />
      <ellipse cx="82" cy="46" rx="9" ry="12" fill="#B07B4F" transform="rotate(24 82 46)" />
      <ellipse cx="37" cy="26" rx="9.5" ry="13" fill="#B07B4F" transform="rotate(-8 37 26)" />
      <ellipse cx="63" cy="26" rx="9.5" ry="13" fill="#B07B4F" transform="rotate(8 63 26)" />
      <path
        d="M50 57C59 57 66 66 66 72C66 78 58 78 50 75C42 78 34 78 34 72C34 66 41 57 50 57Z"
        fill="#FFC9D6"
        stroke="none"
      />
    </>
  ),

  /* ---------- Clothes and home ---------- */
  hat: () => (
    <>
      <path d="M16 62C16 36 32 22 52 22C72 22 84 38 84 62Z" fill="#4C8DF5" />
      <path d="M50 22C44 34 42 48 43 62M50 22C62 32 66 46 66 62" fill="none" stroke="#2F6BD0" />
      <path
        d="M43 58C60 56 84 58 96 70C98 76 92 78 86 76C70 71 34 72 18 72C10 72 10 62 18 61Z"
        fill="#FFC53D"
      />
      <circle cx="51" cy="20" r="5" fill="#FFC53D" />
    </>
  ),
  shoe: () => (
    <>
      <path
        d="M12 34C12 28 18 27 22 30C28 35 38 34 44 28C48 40 60 52 76 54C88 56 93 62 93 72H12Z"
        fill="#FF5C73"
      />
      <path d="M8 70H93C95 78 91 84 84 84H16C10 84 7 78 8 70Z" fill="#FFFFFF" />
      <path d="M48 42L58 36M55 50L65 43M64 54L72 47" fill="none" stroke="#FFFFFF" strokeWidth="5" />
      <circle cx="26" cy="54" r="8" fill="#FFD93B" />
    </>
  ),
  socks: () => (
    <>
      <path d="M50 14H78V54C78 62 74 66 68 70L52 80C42 86 32 74 40 66L50 57Z" fill="#8FD6FF" />
      <path d="M22 20H50V60C50 68 46 72 40 76L26 86C14 92 5 80 13 71L22 63Z" fill="#FF7FA6" />
      <path d="M22 20H50V32H22Z" fill="#FFFFFF" />
      <path d="M50 14H78V26H50Z" fill="#FFFFFF" />
      <path d="M22 44H50M22 54H50" stroke="#FFFFFF" strokeWidth="5" fill="none" />
      <path d="M22 32V63M50 32V60" fill="none" />
    </>
  ),
  shirt: () => (
    <>
      <path d="M34 14C40 24 60 24 66 14L92 28L84 50L74 46V86H26V46L16 50L8 28Z" fill="#5CCB9A" />
      <path d="M34 14C40 24 60 24 66 14" fill="none" stroke="#FFFFFF" strokeWidth="4" />
      <path
        d="M50 42L54.5 51.5L65 53L57.5 60L59.5 70.5L50 65.5L40.5 70.5L42.5 60L35 53L45.5 51.5Z"
        fill="#FFD93B"
      />
    </>
  ),
  jacket: () => (
    <>
      <path
        d="M34 16C40 10 60 10 66 16L88 30L92 74H78L74 52V90H26V52L22 74H8L12 30Z"
        fill="#4C8DF5"
      />
      <path d="M34 16C36 28 64 28 66 16" fill="#2F6BD0" />
      <path d="M50 25V90" />
      <g fill="#FFD93B">
        <circle cx="57" cy="42" r="3.4" />
        <circle cx="57" cy="58" r="3.4" />
        <circle cx="57" cy="74" r="3.4" />
      </g>
    </>
  ),
  pants: () => (
    <>
      <path d="M24 12H76L84 88H58L50 40L42 88H16Z" fill="#5B7FE8" />
      <path d="M23 12H77L78 24H22Z" fill="#3D5EC4" />
      <path d="M50 24V40M30 34C34 40 40 38 42 32M70 34C66 40 60 38 58 32" fill="none" />
    </>
  ),
  chair: () => (
    <>
      <path d="M26 58L20 92M74 58L80 92M36 66V90M64 66V90" fill="none" strokeWidth="6" />
      <rect x="24" y="8" width="52" height="42" rx="10" fill="#FFB454" />
      <path d="M36 18V40M50 18V40M64 18V40" stroke="#D9812A" fill="none" strokeWidth="5" />
      <rect x="16" y="50" width="68" height="16" rx="8" fill="#FF8A3D" />
    </>
  ),
  bed: () => (
    <>
      <path d="M10 22V88M90 50V88" strokeWidth="6" />
      <rect x="10" y="54" width="80" height="24" rx="5" fill="#B682FA" />
      <rect x="15" y="38" width="28" height="18" rx="8" fill="#FFFFFF" />
      <path d="M38 54C44 44 84 42 90 54V66H38Z" fill="#8FD6FF" />
      <path
        d="M58 10H70L58 23H70M76 22H84L76 31H84"
        fill="none"
        stroke="#6D5BD0"
        strokeWidth="3.4"
      />
    </>
  ),
  sofa: () => (
    <>
      <rect x="18" y="22" width="64" height="44" rx="14" fill="#FF9FB9" />
      <path d="M50 24V52" fill="none" />
      <path
        d="M8 46C8 38 22 38 24 48V56H76V48C78 38 92 38 92 46V74C92 79 89 80 86 80H14C11 80 8 79 8 74Z"
        fill="#FF7FA6"
      />
      <path d="M20 80V89M80 80V89" strokeWidth="6" />
    </>
  ),
  door: () => (
    <>
      <rect x="22" y="8" width="56" height="84" rx="5" fill="#D9812A" />
      <rect x="31" y="17" width="38" height="26" rx="4" fill="#BDE9FF" />
      <rect x="31" y="52" width="38" height="30" rx="4" fill="#F0A04B" />
      <circle cx="66" cy="48" r="4" fill="#FFD93B" />
    </>
  ),
  toothbrush: () => (
    <>
      <g transform="rotate(-38 50 50)">
        <rect x="2" y="46" width="96" height="13" rx="6.5" fill="#5BB8FF" />
        <rect x="66" y="28" width="28" height="18" rx="3" fill="#FFFFFF" />
        <path d="M73 28V46M80 28V46M87 28V46" fill="none" strokeWidth="2.2" />
        <path d="M64 28C64 16 72 20 76 17C82 13 86 20 92 19C98 20 97 28 95 29H66Z" fill="#7FE3C1" />
      </g>
      <circle cx="26" cy="26" r="6" fill="#DDF3FF" strokeWidth="2.4" />
      <circle cx="39" cy="14" r="4" fill="#DDF3FF" strokeWidth="2.4" />
    </>
  ),
  teeth: () => (
    <>
      <circle cx="50" cy="50" r="39" fill="#FFD27A" />
      <circle cx="34" cy="38" r="5" fill={INK} stroke="none" />
      <circle cx="66" cy="38" r="5" fill={INK} stroke="none" />
      <path d="M22 52H78C78 74 66 80 50 80C34 80 22 74 22 52Z" fill="#FFFFFF" />
      <path d="M22 64H78M36 52V77M50 52V80M64 52V77" fill="none" strokeWidth="2.4" />
    </>
  ),
  soap: () => (
    <>
      <circle cx="28" cy="25" r="11" fill="#DDF3FF" />
      <circle cx="50" cy="16" r="7" fill="#DDF3FF" />
      <circle cx="70" cy="28" r="9" fill="#DDF3FF" />
      <rect x="12" y="42" width="76" height="44" rx="19" fill="#7FE3C1" />
      <path d="M24 56C26 50 31 49 36 49" fill="none" stroke="#FFFFFF" strokeWidth="5" />
      <Face y={64} s={0.95} />
    </>
  ),
  hands: () => (
    <>
      <path
        d="M10 60C10 48 18 46 22 52L30 60L26 30C25 22 34 21 36 28L40 48L41 24C41 16 50 16 50 24V88H34C20 86 10 74 10 60Z"
        fill="#FFCDA3"
      />
      <path
        d="M90 60C90 48 82 46 78 52L70 60L74 30C75 22 66 21 64 28L60 48L59 24C59 16 50 16 50 24V88H66C80 86 90 74 90 60Z"
        fill="#FFCDA3"
      />
      <circle cx="16" cy="24" r="6" fill="#BDE9FF" strokeWidth="2.4" />
      <circle cx="84" cy="22" r="5" fill="#BDE9FF" strokeWidth="2.4" />
    </>
  ),
  towel: () => (
    <>
      <path d="M8 18H92" strokeWidth="6" />
      <path d="M24 18H76V84H24Z" fill="#FFD27A" />
      <path d="M24 60H76M24 70H76" stroke="#FF8A3D" strokeWidth="6" />
      <path d="M24 18H76V84H24Z" fill="none" />
      <path d="M30 84V91M40 84V91M50 84V91M60 84V91M70 84V91" fill="none" />
    </>
  ),
  spoon: () => (
    <g transform="rotate(35 50 50)">
      <rect x="45" y="44" width="10" height="52" rx="5" fill="#C9D3E3" />
      <ellipse cx="50" cy="26" rx="19" ry="24" fill="#DEE6F2" />
      <ellipse cx="50" cy="28" rx="11" ry="15" fill="#B9C5D9" stroke="none" />
    </g>
  ),
  laundry: () => (
    <>
      <path d="M22 42C18 24 34 14 42 26C46 12 66 14 64 28C76 20 84 32 78 42Z" fill="#FF9FB9" />
      <path d="M42 26C44 32 42 38 40 42M64 28C62 34 62 38 63 42" fill="none" />
      <path d="M12 42H88L80 84C79 88 77 90 73 90H27C23 90 21 88 20 84Z" fill="#E3A862" />
      <path d="M17 56H83M19 70H81M36 42L39 90M50 42V90M64 42L61 90" fill="none" stroke="#B97A35" />
      <path d="M12 42H88L80 84C79 88 77 90 73 90H27C23 90 21 88 20 84Z" fill="none" />
    </>
  ),
  bag: () => (
    <>
      <path d="M36 22C36 8 64 8 64 22" fill="none" strokeWidth="5" />
      <path
        d="M22 40C22 24 34 18 50 18C66 18 78 24 78 40V82C78 88 74 91 68 91H32C26 91 22 88 22 82Z"
        fill="#FF7A59"
      />
      <rect x="10" y="48" width="12" height="28" rx="5" fill="#FFB454" />
      <rect x="78" y="48" width="12" height="28" rx="5" fill="#FFB454" />
      <path d="M32 62H68V82C68 84 66 85 64 85H36C34 85 32 84 32 82Z" fill="#FFB454" />
      <Face y={42} s={0.85} />
    </>
  ),
  umbrella: () => (
    <>
      <path d="M50 44V80C50 92 34 92 34 81" fill="none" strokeWidth="5" />
      <path
        d="M50 12C26 12 9 30 8 52C14 45 24 45 29 52C35 44 45 44 50 52C55 44 65 44 71 52C76 45 86 45 92 52C91 30 74 12 50 12Z"
        fill="#FF5C73"
      />
      <path
        d="M50 12C38 22 31 36 29 52C35 44 45 44 50 52C55 44 65 44 71 52C69 36 62 22 50 12Z"
        fill="#FFD93B"
      />
      <path d="M50 12V6" />
    </>
  ),

  /* ---------- School and tools ---------- */
  ball: () => (
    <>
      <circle cx="50" cy="50" r="39" fill="#FFFFFF" />
      <path d="M50 32L67 44L60 64H40L33 44Z" fill="#4C8DF5" />
      <path d="M36 14L50 21L64 14C55 10 45 10 36 14Z" fill="#4C8DF5" />
      <path d="M85 34L79 48L88 58C90 50 89 41 85 34Z" fill="#4C8DF5" />
      <path d="M15 34L21 48L12 58C10 50 11 41 15 34Z" fill="#4C8DF5" />
      <path d="M72 82L68 72L58 88C63 87 68 85 72 82Z" fill="#4C8DF5" />
      <path d="M28 82L32 72L42 88C37 87 32 85 28 82Z" fill="#4C8DF5" />
      <path d="M50 32V21M67 44L79 48M60 64L68 72M40 64L32 72M33 44L21 48" fill="none" />
    </>
  ),
  book: () => (
    <>
      <path
        d="M8 24C22 16 40 18 50 28C60 18 78 16 92 24V80C78 73 60 75 50 84C40 75 22 73 8 80Z"
        fill="#4C8DF5"
      />
      <path d="M15 22C28 17 42 20 50 29V78C40 70 27 68 15 72Z" fill="#FFFFFF" />
      <path d="M85 22C72 17 58 20 50 29V78C60 70 73 68 85 72Z" fill="#FFFFFF" />
      <circle cx="32" cy="38" r="7" fill="#FFD93B" strokeWidth="2.4" />
      <path
        d="M23 56L41 58M60 36L76 33M60 46L76 43M60 56L76 53"
        fill="none"
        stroke="#9DB6E8"
        strokeWidth="3.4"
      />
    </>
  ),
  pencil: () => (
    <g transform="rotate(42 50 50)">
      <path d="M36 24H64V72L50 96L36 72Z" fill="#FFD93B" />
      <path d="M36 72L50 96L64 72C59 68 55 75 50 72C45 75 41 68 36 72Z" fill="#FFE8C7" />
      <path d="M45.5 88L50 96L54.5 88Z" fill={INK} />
      <rect x="36" y="14" width="28" height="10" fill="#C9D3E3" />
      <path d="M36 14C36 0 64 0 64 14Z" fill="#FF8FA3" />
      <Face y={46} s={0.62} />
    </g>
  ),
  crayon: (color) => (
    <g transform="rotate(32 50 50)">
      <path d="M43 6H57L64 26H36Z" fill={color ?? '#FF5C73'} />
      <rect x="32" y="26" width="36" height="66" rx="4" fill={color ?? '#FF5C73'} />
      <rect x="32" y="36" width="36" height="42" fill="#FFFFFF" opacity="0.88" />
      <path d="M32 36H68M32 78H68" fill="none" />
      <Face y={56} s={0.72} />
    </g>
  ),
  brush: () => (
    <g transform="rotate(38 50 50)">
      <rect x="44" y="38" width="12" height="58" rx="6" fill="#FFB454" />
      <rect x="40" y="28" width="20" height="14" rx="2" fill="#C9D3E3" />
      <path d="M40 28C34 18 46 12 50 2C54 12 66 18 60 28Z" fill="#4C8DF5" />
    </g>
  ),
  sponge: () => (
    <>
      <rect x="10" y="34" width="80" height="46" rx="12" fill="#FFD93B" />
      <path d="M10 66H90V70C90 76 86 80 80 80H20C14 80 10 76 10 70Z" fill="#5CCB9A" />
      <g fill="#E0A800" stroke="none">
        <circle cx="22" cy="44" r="3" />
        <circle cx="78" cy="42" r="3.4" />
        <circle cx="80" cy="56" r="2.4" />
        <circle cx="22" cy="58" r="2.4" />
      </g>
      <Face y={51} s={0.8} />
    </>
  ),
  laptop: () => (
    <>
      <rect x="18" y="18" width="64" height="46" rx="6" fill="#5B7FE8" />
      <rect x="25" y="25" width="50" height="32" rx="3" fill="#DDF3FF" />
      <path d="M8 66H92L88 80C87 82 86 83 84 83H16C14 83 13 82 12 80Z" fill="#C9D3E3" />
      <path d="M40 72H60" stroke="#8D9AB3" strokeWidth="4" />
      <Face y={40} s={0.72} />
    </>
  ),
  headphones: () => (
    <>
      <path
        d="M18 60V50C18 30 32 14 50 14C68 14 82 30 82 50V60"
        fill="none"
        strokeWidth="8"
        stroke="#6D5BD0"
      />
      <rect x="9" y="50" width="22" height="36" rx="10" fill="#FF7FA6" />
      <rect x="69" y="50" width="22" height="36" rx="10" fill="#FF7FA6" />
      <path d="M50 46V68M50 46C58 46 62 50 62 56" fill="none" />
      <ellipse cx="45.5" cy="69" rx="6" ry="4.6" fill={INK} stroke="none" />
    </>
  ),
  speaker: () => (
    <>
      <path d="M10 38H28L52 18V82L28 62H10Z" fill="#FFB454" />
      <path
        d="M64 36C72 44 72 56 64 64M75 25C90 40 90 60 75 75"
        fill="none"
        stroke="#4C8DF5"
        strokeWidth="6"
      />
    </>
  ),
  megaphone: () => (
    <>
      <path d="M12 42H30V64H12C7 64 7 42 12 42Z" fill="#FFFFFF" />
      <path d="M30 42L74 20V86L30 64Z" fill="#FF5C73" />
      <path d="M20 64L26 84H38L33 65" fill="#FFB454" />
      <path d="M83 38L94 30M85 53H97M83 68L94 76" fill="none" stroke="#FF8A3D" strokeWidth="5" />
    </>
  ),
  drum: () => (
    <>
      <path d="M12 42V72C12 82 30 90 50 90C70 90 88 82 88 72V42Z" fill="#FF5C73" />
      <path d="M14 48L30 84L46 54L62 88L86 50" fill="none" stroke="#FFD93B" strokeWidth="4" />
      <ellipse cx="50" cy="42" rx="38" ry="14" fill="#FFF1DC" />
      <path d="M40 38L16 12M60 38L84 12" stroke="#B97A35" strokeWidth="5" />
      <circle cx="16" cy="12" r="5" fill="#FFD93B" />
      <circle cx="84" cy="12" r="5" fill="#FFD93B" />
    </>
  ),
  puzzle: () => (
    <path
      d="M16 32H38C30 16 58 10 58 24C58 28 55 30 54 32H76V52C78 51 80 48 84 48C98 48 94 76 78 68L76 66V88H54C62 74 34 72 38 86L38 88H16V66C2 74 0 46 14 50L16 52Z"
      fill="#5CCB9A"
    />
  ),
  dice: () => (
    <>
      <path d="M50 8L88 26V70L50 92L12 70V26Z" fill="#FFFFFF" />
      <path d="M50 8L88 26L50 46L12 26Z" fill="#FF8FA3" />
      <path d="M50 46V92" />
      <g fill={INK} stroke="none">
        <ellipse cx="50" cy="27" rx="7" ry="4" />
        <ellipse cx="26" cy="46" rx="4" ry="5.5" />
        <ellipse cx="37" cy="70" rx="4" ry="5.5" />
        <ellipse cx="62" cy="54" rx="3.6" ry="5" />
        <ellipse cx="69" cy="61" rx="3.6" ry="5" />
        <ellipse cx="77" cy="67" rx="3.6" ry="5" />
      </g>
    </>
  ),
  ruler: () => (
    <g transform="rotate(-28 50 50)">
      <rect x="4" y="34" width="92" height="32" rx="5" fill="#FFD93B" />
      <path d="M16 34V48M27 34V43M38 34V48M49 34V43M60 34V48M71 34V43M82 34V48" fill="none" />
    </g>
  ),
  clock: () => (
    <>
      <path d="M28 84L20 94M72 84L80 94" strokeWidth="6" />
      <circle cx="24" cy="18" r="11" fill="#FFB454" />
      <circle cx="76" cy="18" r="11" fill="#FFB454" />
      <circle cx="50" cy="53" r="37" fill="#5BB8FF" />
      <circle cx="50" cy="53" r="28" fill="#FFFFFF" />
      <path d="M50 30V35M50 71V76M27 53H32M68 53H73" fill="none" />
      <path d="M50 53V37M50 53L62 60" fill="none" strokeWidth="5" />
      <circle cx="50" cy="53" r="3.6" fill="#FF5C73" />
    </>
  ),
  money: () => (
    <>
      <rect x="6" y="24" width="88" height="52" rx="8" fill="#6FD08C" />
      <rect x="14" y="32" width="72" height="36" rx="5" fill="none" stroke="#2F8F52" />
      <circle cx="50" cy="50" r="15" fill="#E4FBE9" />
      <text
        x="50"
        y="56"
        textAnchor="middle"
        fontSize="16"
        fontWeight="800"
        fill="#1F6B3B"
        stroke="none"
      >
        RM
      </text>
    </>
  ),
  coin: () => (
    <>
      <circle cx="50" cy="50" r="38" fill="#FFC53D" />
      <circle cx="50" cy="50" r="28" fill="#FFE08A" />
      <text
        x="50"
        y="58"
        textAnchor="middle"
        fontSize="22"
        fontWeight="800"
        fill="#8A5A00"
        stroke="none"
      >
        sen
      </text>
    </>
  ),
  shield: () => (
    <>
      <path d="M32 44V30C32 6 68 6 68 30V44" fill="none" strokeWidth="8" stroke="#8D9AB3" />
      <rect x="18" y="42" width="64" height="50" rx="12" fill="#FFC53D" />
      <circle cx="50" cy="62" r="6.5" fill={INK} stroke="none" />
      <path d="M50 64V76" strokeWidth="6" />
    </>
  ),

  /* ---------- Vehicles ---------- */
  car: () => (
    <>
      <path
        d="M20 50L30 30C32 26 35 24 40 24H62C66 24 69 26 72 30L82 48C90 50 95 54 95 62V72H5V60C5 54 10 50 20 50Z"
        fill="#FF5C73"
      />
      <path d="M30 48L37 33H48V48ZM54 48V33H62L70 48Z" fill="#DDF3FF" />
      <circle cx="89" cy="60" r="4" fill="#FFD93B" strokeWidth="2.4" />
      <Face x={50} y={57} s={0.62} />
      <Wheel x={26} y={74} r={12} />
      <Wheel x={74} y={74} r={12} />
    </>
  ),
  bus: () => (
    <>
      <rect x="8" y="16" width="84" height="60" rx="12" fill="#FFC53D" />
      <rect x="16" y="25" width="20" height="17" rx="4" fill="#DDF3FF" />
      <rect x="41" y="25" width="20" height="17" rx="4" fill="#DDF3FF" />
      <rect x="66" y="25" width="19" height="17" rx="4" fill="#DDF3FF" />
      <Face x={50} y={55} s={0.75} />
      <path d="M8 67H92" stroke="#D9812A" fill="none" />
      <Wheel x={28} y={78} r={11} />
      <Wheel x={72} y={78} r={11} />
    </>
  ),
  bike: () => (
    <>
      <circle cx="24" cy="66" r="19" fill="#FFFFFF" />
      <circle cx="76" cy="66" r="19" fill="#FFFFFF" />
      <path
        d="M24 66L38 38H66L76 66M38 38L50 66L66 38M24 66H50"
        fill="none"
        stroke="#35B96F"
        strokeWidth="6"
      />
      <path d="M32 30H45M38 38V30M66 38L63 24H75" fill="none" strokeWidth="5" />
      <circle cx="24" cy="66" r="4" fill="#FFC53D" />
      <circle cx="76" cy="66" r="4" fill="#FFC53D" />
      <circle cx="50" cy="66" r="4.5" fill="#FFC53D" />
    </>
  ),
  train: () => (
    <>
      <path d="M22 32C18 22 28 18 32 21C32 12 44 12 45 19" fill="#E5E7EB" />
      <rect x="20" y="32" width="13" height="20" rx="3" fill="#FF8A3D" />
      <path d="M12 50H56V30C56 26 58 24 62 24H86C90 24 92 26 92 30V76H12Z" fill="#4C8DF5" />
      <rect x="63" y="32" width="21" height="17" rx="4" fill="#DDF3FF" />
      <Face x={36} y={61} s={0.7} />
      <path d="M12 76L4 84H20Z" fill="#FF5C73" />
      <Wheel x={32} y={81} r={9} />
      <Wheel x={55} y={81} r={9} />
      <Wheel x={78} y={81} r={9} />
    </>
  ),

  /* ---------- Nature ---------- */
  sun: () => (
    <>
      <path
        d="M50 3L58 15L70 8L73 22L87 22L84 36L97 43L87 53L95 65L81 69L81 83L67 81L60 94L50 84L40 94L33 81L19 83L19 69L5 65L13 53L3 43L16 36L13 22L27 22L30 8L42 15Z"
        fill="#FF9B2F"
      />
      <circle cx="50" cy="50" r="29" fill="#FFD93B" />
      <Face y={50} />
    </>
  ),
  moon: () => (
    <>
      <path
        d="M62 10C32 8 12 28 12 52C12 76 32 92 56 90C70 89 82 81 88 69C64 74 44 58 46 36C47 25 53 16 62 10Z"
        fill="#FFD93B"
      />
      <circle cx="26" cy="47" r="3.6" fill={INK} stroke="none" />
      <path d="M34 47C35 50 38 51 41 50" fill="none" />
      <path d="M24 59C27 64 33 64 36 60" fill="none" />
      <path
        d="M78 18L80.6 25L88 26L82.4 30.6L84 38L78 34L72 38L73.6 30.6L68 26L75.4 25Z"
        fill="#8FD6FF"
        strokeWidth="2.4"
      />
    </>
  ),
  star: () => (
    <>
      <path
        d="M50 6L62.5 33L92 36.5L70 56.5L76 86L50 71L24 86L30 56.5L8 36.5L37.5 33Z"
        fill="#FFD93B"
      />
      <Face y={49} s={0.85} />
    </>
  ),
  heart: (color) => (
    <>
      <path
        d="M50 88C24 70 8 54 8 35C8 21 18 12 30 12C39 12 46 17 50 25C54 17 61 12 70 12C82 12 92 21 92 35C92 54 76 70 50 88Z"
        fill={color ?? '#4C8DF5'}
      />
      <ellipse
        cx="25"
        cy="29"
        rx="8"
        ry="5"
        fill="#FFFFFF"
        opacity="0.5"
        stroke="none"
        transform="rotate(-35 25 29)"
      />
      <Face y={43} />
    </>
  ),
  flower: () => (
    <>
      <g fill="#FF9FCB">
        <circle cx="50" cy="21" r="16" />
        <circle cx="77" cy="40" r="16" />
        <circle cx="67" cy="73" r="16" />
        <circle cx="33" cy="73" r="16" />
        <circle cx="23" cy="40" r="16" />
      </g>
      <circle cx="50" cy="50" r="21" fill="#FFD93B" />
      <Face y={49} s={0.78} />
    </>
  ),
  tree: () => (
    <>
      <path d="M42 60H58L61 92H39Z" fill="#A9713F" />
      <path
        d="M50 6C64 4 76 14 75 26C88 28 94 42 87 53C82 64 66 68 50 66C34 68 18 64 13 53C6 42 12 28 25 26C24 14 36 4 50 6Z"
        fill="#5CCB5F"
      />
      <circle cx="26" cy="50" r="4" fill="#FF5C73" strokeWidth="2.4" />
      <circle cx="74" cy="36" r="4" fill="#FF5C73" strokeWidth="2.4" />
      <Face y={38} />
    </>
  ),
  leaf: () => (
    <>
      <path d="M14 88L30 70" strokeWidth="5" />
      <path d="M26 74C8 42 34 10 88 10C92 60 62 92 26 74Z" fill="#5CCB5F" />
      <path d="M28 72L70 30" fill="none" stroke="#2F9E44" />
      <Face x={58} y={46} s={0.75} />
    </>
  ),
  rain: () => (
    <>
      <path
        d="M26 58C12 58 6 48 8 39C10 30 18 26 25 28C28 14 40 7 52 9C64 11 72 20 72 29C84 27 93 34 93 44C93 53 86 58 76 58Z"
        fill="#CFE6FF"
      />
      <g fill="#4DB8FF">
        <path d="M26 66C31 73 33 77 31 81C29 85 23 85 21 81C19 77 21 73 26 66Z" />
        <path d="M50 72C55 79 57 83 55 87C53 91 47 91 45 87C43 83 45 79 50 72Z" />
        <path d="M74 66C79 73 81 77 79 81C77 85 71 85 69 81C67 77 69 73 74 66Z" />
      </g>
      <Face y={38} s={0.9} />
    </>
  ),
  cloud: () => (
    <>
      <path
        d="M27 78C12 78 4 66 7 54C10 44 19 40 27 42C30 26 43 18 56 20C69 22 77 32 78 44C89 43 96 51 95 62C94 72 86 78 76 78Z"
        fill="#EAF5FF"
      />
      <Face y={55} />
    </>
  ),
  ice: () => (
    <>
      <path d="M50 8L88 28V72L50 92L12 72V28Z" fill="#BDE9FF" />
      <path d="M50 8L88 28L50 48L12 28Z" fill="#E9F9FF" />
      <path d="M50 48V92" fill="none" />
      <path d="M22 42V60M78 44V56" stroke="#FFFFFF" strokeWidth="5" />
      <g transform="translate(0 6)">
        <circle cx="30" cy="58" r="3.4" fill={INK} stroke="none" />
        <circle cx="70" cy="58" r="3.4" fill={INK} stroke="none" />
      </g>
    </>
  ),
  rock: () => (
    <>
      <path
        d="M10 78C6 58 20 34 42 28C62 23 82 38 90 62C94 76 90 84 80 84H20C14 84 11 82 10 78Z"
        fill="#B4896A"
      />
      <path d="M24 52C30 44 38 40 46 39" fill="none" stroke="#E0BFA4" strokeWidth="5" />
      <Face y={63} />
    </>
  ),
  feather: () => (
    <>
      <path d="M12 92L30 70" strokeWidth="5" />
      <path d="M26 74C18 44 44 12 86 8C92 44 66 80 26 74Z" fill="#8FD6FF" />
      <path
        d="M28 72L76 20M42 56L36 40M54 44L50 26M44 58L62 60M56 46L76 44"
        fill="none"
        stroke="#3F9BD8"
      />
    </>
  ),
  wind: () => (
    <>
      <path
        d="M8 38H58C74 38 74 16 58 18C52 19 50 24 52 28"
        fill="none"
        stroke="#5BB8FF"
        strokeWidth="8"
      />
      <path
        d="M8 56H78C94 56 94 80 78 78C72 77 70 72 72 68"
        fill="none"
        stroke="#7FD6C2"
        strokeWidth="8"
      />
      <path d="M8 74H44C56 74 56 92 44 90" fill="none" stroke="#B9A5F5" strokeWidth="8" />
    </>
  ),
  bubbles: () => (
    <>
      <circle cx="38" cy="58" r="29" fill="#D5F1FF" />
      <circle cx="76" cy="32" r="16" fill="#E9DDFF" />
      <circle cx="78" cy="76" r="10" fill="#D8F8E8" />
      <path
        d="M20 54C21 46 26 41 32 39M67 30C68 27 70 25 73 24"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="5"
      />
      <Face x={38} y={60} s={0.85} />
    </>
  ),

  /* ---------- Shapes: deliberately plain so the shape and colour are the lesson ---------- */
  circle: (color) => (
    <>
      <circle cx="50" cy="50" r="38" fill={color ?? '#2F7BFF'} />
      <ellipse
        cx="35"
        cy="29"
        rx="10"
        ry="5.5"
        fill="#FFFFFF"
        opacity="0.5"
        stroke="none"
        transform="rotate(-28 35 29)"
      />
    </>
  ),
  square: (color) => (
    <>
      <rect x="14" y="14" width="72" height="72" rx="9" fill={color ?? '#EF3E46'} />
      <rect x="23" y="23" width="24" height="8" rx="4" fill="#FFFFFF" opacity="0.5" stroke="none" />
    </>
  ),
  triangle: (color) => (
    <>
      <path d="M50 12L91 84H9Z" fill={color ?? '#FF8A3D'} />
      <path d="M46 32L36 50" stroke="#FFFFFF" strokeWidth="7" opacity="0.5" />
    </>
  ),
  diamond: (color) => (
    <>
      <path d="M50 8L90 50L50 92L10 50Z" fill={color ?? '#19B5C9'} />
      <path d="M44 24L28 42" stroke="#FFFFFF" strokeWidth="7" opacity="0.5" />
    </>
  ),
  paint: (color) => (
    <>
      <path
        d="M48 10C60 6 66 20 76 20C90 20 94 34 86 44C82 50 92 58 88 70C83 84 68 78 60 86C52 94 38 92 34 82C30 74 18 78 12 68C6 57 18 50 16 42C13 30 22 22 32 24C41 25 40 13 48 10Z"
        fill={color ?? '#2F7BFF'}
      />
      <ellipse
        cx="36"
        cy="38"
        rx="9"
        ry="6"
        fill="#FFFFFF"
        opacity="0.5"
        stroke="none"
        transform="rotate(-25 36 38)"
      />
    </>
  ),

  /* ---------- Feelings ---------- */
  happy: () => (
    <MoodHead fill="#FFD23F">
      <path d="M27 45C29 37 39 37 41 45M59 45C61 37 71 37 73 45" fill="none" strokeWidth="5" />
      <path d="M27 57H73C72 73 62 79 50 79C38 79 28 73 27 57Z" fill="#8C2F4B" />
      <path
        d="M36 74C40 67 60 67 64 74C60 78 55 79 50 79C45 79 40 78 36 74Z"
        fill="#FF7A94"
        stroke="none"
      />
      <ellipse cx="20" cy="56" rx="5.5" ry="3.8" fill="#FF8F6B" stroke="none" />
      <ellipse cx="80" cy="56" rx="5.5" ry="3.8" fill="#FF8F6B" stroke="none" />
    </MoodHead>
  ),
  sad: () => (
    <MoodHead fill="#8FC4FF">
      <path d="M24 38L38 32M76 38L62 32" fill="none" strokeWidth="4" />
      <circle cx="34" cy="48" r="5.5" fill={INK} stroke="none" />
      <circle cx="66" cy="48" r="5.5" fill={INK} stroke="none" />
      <path d="M34 73C40 62 60 62 66 73" fill="none" strokeWidth="5" />
      <path
        d="M72 56C77 63 79 67 77 71C75 75 69 75 67 71C65 67 67 63 72 56Z"
        fill="#2F8FE0"
        strokeWidth="2.4"
      />
    </MoodHead>
  ),
  calm: () => (
    <MoodHead fill="#9BE3C0">
      <path d="M26 48C29 54 38 54 41 48M59 48C62 54 71 54 74 48" fill="none" strokeWidth="5" />
      <path d="M38 66C43 71 57 71 62 66" fill="none" strokeWidth="5" />
      <ellipse cx="23" cy="62" rx="5.5" ry="3.8" fill="#FF9FB2" stroke="none" />
      <ellipse cx="77" cy="62" rx="5.5" ry="3.8" fill="#FF9FB2" stroke="none" />
    </MoodHead>
  ),
  tired: () => (
    <>
      <MoodHead fill="#C9B8FA">
        <path d="M24 50H41M59 50H76" fill="none" strokeWidth="5" />
        <path d="M27 57H38M62 57H73" fill="none" stroke="#8E78D6" />
        <ellipse cx="50" cy="71" rx="7.5" ry="9" fill="#8C2F4B" />
      </MoodHead>
      <path d="M74 6H88L74 21H88" fill="#FFFFFF" stroke="#6D5BD0" strokeWidth="4" />
    </>
  ),
  surprised: () => (
    <MoodHead fill="#FFC27A">
      <path d="M24 27C28 22 35 22 39 26M61 26C65 22 72 22 76 27" fill="none" strokeWidth="4" />
      <circle cx="34" cy="44" r="9" fill="#FFFFFF" />
      <circle cx="66" cy="44" r="9" fill="#FFFFFF" />
      <circle cx="34" cy="44" r="4" fill={INK} stroke="none" />
      <circle cx="66" cy="44" r="4" fill={INK} stroke="none" />
      <ellipse cx="50" cy="70" rx="9" ry="12" fill="#8C2F4B" />
    </MoodHead>
  ),
  angry: () => (
    <MoodHead fill="#FF8577">
      <path d="M22 35L42 44M78 35L58 44" fill="none" strokeWidth="6" />
      <circle cx="35" cy="51" r="5" fill={INK} stroke="none" />
      <circle cx="65" cy="51" r="5" fill={INK} stroke="none" />
      <path d="M34 74C41 64 59 64 66 74" fill="none" strokeWidth="5" />
    </MoodHead>
  ),

  /* ---------- Requests and actions ---------- */
  help: () => (
    <>
      <path d="M72 54C82 44 84 28 82 14" fill="none" strokeWidth="13" />
      <path d="M72 54C82 44 84 28 82 14" fill="none" stroke="#FFCDA3" strokeWidth="8" />
      <path d="M16 92C16 70 30 60 48 60C66 60 80 70 80 92Z" fill="#4C8DF5" />
      <circle cx="46" cy="38" r="24" fill="#FFCDA3" />
      <path
        d="M22 36C20 18 34 10 48 11C62 12 72 22 70 36C62 34 56 28 52 23C46 32 34 36 22 36Z"
        fill="#5B3A29"
      />
      <Face x={46} y={43} s={0.72} />
      <circle cx="82" cy="12" r="7" fill="#FFCDA3" />
    </>
  ),
  kind: () => (
    <>
      <path
        d="M50 38C38 28 30 21 30 13C30 6 40 3 50 13C60 3 70 6 70 13C70 21 62 28 50 38Z"
        fill="#FF6B8B"
      />
      <path
        d="M6 50L24 42L50 56L76 42L94 50V74L78 78L58 92C53 95 48 93 45 90L20 74L6 74Z"
        fill="#FFCDA3"
      />
      <path d="M50 56L38 68C44 74 52 70 56 64L78 78" fill="none" />
      <path d="M6 48H16V76H6ZM84 48H94V76H84Z" fill="#5CCB9A" />
    </>
  ),
  please: () => (
    <>
      <path d="M50 12C44 22 38 40 34 56L22 74L38 90L50 78Z" fill="#FFCDA3" />
      <path d="M50 12C56 22 62 40 66 56L78 74L62 90L50 78Z" fill="#FFDDBF" />
      <path d="M22 72L36 86L30 95L14 80ZM78 72L64 86L70 95L86 80Z" fill="#B682FA" />
      <path
        d="M22 26L14 20M20 40H10M78 26L86 20M80 40H90"
        fill="none"
        stroke="#FFB02E"
        strokeWidth="5"
      />
    </>
  ),
  wave: () => (
    <>
      <path
        d="M30 50L26 26C25 18 34 16 36 24L40 42L42 18C42 10 52 10 52 18L53 42L58 22C60 14 69 17 67 25L62 50L70 44C77 39 84 46 79 53L66 74C58 88 40 90 32 80C26 72 31 60 30 50Z"
        fill="#FFCDA3"
      />
      <path
        d="M14 34C10 42 10 50 14 58M86 20C91 25 93 31 93 37"
        fill="none"
        stroke="#5BB8FF"
        strokeWidth="5"
      />
    </>
  ),
  break: () => (
    <>
      <circle cx="50" cy="50" r="39" fill="#B9A5F5" />
      <rect x="32" y="30" width="13" height="40" rx="5" fill="#FFFFFF" />
      <rect x="55" y="30" width="13" height="40" rx="5" fill="#FFFFFF" />
    </>
  ),
  check: () => (
    <>
      <circle cx="50" cy="50" r="39" fill="#4CC97B" />
      <path d="M30 52L44 66L71 36" fill="none" stroke="#FFFFFF" strokeWidth="11" />
    </>
  ),
  run: () => (
    <>
      <path d="M6 40H20M4 54H16M8 68H20" stroke="#5BB8FF" strokeWidth="5" />
      <path d="M52 62L36 74L28 90M56 62L70 72L66 90" fill="none" strokeWidth="13" />
      <path d="M52 62L36 74L28 90M56 62L70 72L66 90" fill="none" stroke="#4C8DF5" strokeWidth="8" />
      <path d="M50 42L32 50M62 44L82 48" fill="none" strokeWidth="12" />
      <path d="M50 42L32 50M62 44L82 48" fill="none" stroke="#FFCDA3" strokeWidth="7" />
      <path d="M46 40C48 34 64 34 66 42L62 66H46Z" fill="#FF5C73" />
      <circle cx="62" cy="21" r="16" fill="#FFCDA3" />
      <path
        d="M46 21C44 8 56 3 66 5C74 7 78 13 77 18C66 18 58 14 54 13C52 18 50 20 46 21Z"
        fill="#5B3A29"
      />
      <circle cx="68" cy="22" r="2.8" fill={INK} stroke="none" />
      <path d="M65 29C68 31 71 30 73 28" fill="none" strokeWidth="2.4" />
    </>
  ),
  walk: () => (
    <>
      <path d="M48 62L40 90M54 62L64 90" fill="none" strokeWidth="13" />
      <path d="M48 62L40 90M54 62L64 90" fill="none" stroke="#4C8DF5" strokeWidth="8" />
      <path d="M44 44L32 60M58 44L70 58" fill="none" strokeWidth="12" />
      <path d="M44 44L32 60M58 44L70 58" fill="none" stroke="#FFCDA3" strokeWidth="7" />
      <path d="M40 42C42 34 60 34 62 42L60 66H42Z" fill="#5CCB5F" />
      <circle cx="51" cy="21" r="16" fill="#FFCDA3" />
      <path
        d="M35 22C33 8 46 3 55 5C64 7 68 14 66 20C56 19 50 15 46 13C44 19 40 22 35 22Z"
        fill="#5B3A29"
      />
      <circle cx="57" cy="23" r="2.8" fill={INK} stroke="none" />
      <path d="M54 30C57 32 60 31 62 29" fill="none" strokeWidth="2.4" />
    </>
  ),
} satisfies Record<string, Draw>;

export type MotifKey = keyof typeof DRAWINGS;

export const MOTIF_KEYS = Object.keys(DRAWINGS) as MotifKey[];

export interface CartoonArtProps {
  motif: MotifKey;
  size?: number;
  colorHex?: string;
  /** Position when nested inside another SVG (activity cover scenes). */
  x?: number;
  y?: number;
}

export function CartoonArt({ motif, size = 96, colorHex, x, y }: CartoonArtProps) {
  const draw: Draw = DRAWINGS[motif];
  return (
    <svg
      x={x}
      y={y}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      data-motif={motif}
    >
      <g stroke={INK} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        {draw(colorHex)}
      </g>
    </svg>
  );
}

export type SparkBuddyPose = 'wave' | 'point' | 'cheer';

export interface SparkBuddyProps {
  pose?: SparkBuddyPose;
  size?: number;
}

/** The MindSpark purple spark sprite, who guides learners through the tutorial. */
export function SparkBuddy({ pose = 'wave', size = 140 }: SparkBuddyProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 140 140"
      fill="none"
      aria-hidden="true"
      data-artwork={`spark-buddy-${pose}`}
    >
      <ellipse cx="68" cy="130" rx="34" ry="5" fill="#1E1B4B" opacity="0.12" />
      <g stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        {pose === 'cheer' ? (
          <path d="M34 78C22 70 16 58 18 44M102 78C114 70 120 58 118 44" strokeWidth="15" />
        ) : pose === 'point' ? (
          <path d="M34 86C24 90 20 98 22 106M100 80C112 80 122 78 130 74" strokeWidth="15" />
        ) : (
          <path d="M34 86C24 90 20 98 22 106M100 78C112 70 118 58 118 46" strokeWidth="15" />
        )}
        {pose === 'cheer' ? (
          <path
            d="M34 78C22 70 16 58 18 44M102 78C114 70 120 58 118 44"
            strokeWidth="8.5"
            stroke="#9B6BF5"
          />
        ) : pose === 'point' ? (
          <path
            d="M34 86C24 90 20 98 22 106M100 80C112 80 122 78 130 74"
            strokeWidth="8.5"
            stroke="#9B6BF5"
          />
        ) : (
          <path
            d="M34 86C24 90 20 98 22 106M100 78C112 70 118 58 118 46"
            strokeWidth="8.5"
            stroke="#9B6BF5"
          />
        )}
        <path d="M54 118V128M82 118V128" strokeWidth="9" />
        <path d="M68 36C68 28 66 24 68 20" />
        <path
          d="M68 2L72 12L82 13L74.5 19.5L77 29L68 23.5L59 29L61.5 19.5L54 13L64 12Z"
          fill="#FFD23F"
          strokeWidth="3.4"
        />
        <path
          d="M28 88C28 54 42 34 68 34C94 34 108 54 108 88C108 112 94 122 68 122C42 122 28 112 28 88Z"
          fill="#9B6BF5"
        />
        <path
          d="M46 98C46 84 55 78 68 78C81 78 90 84 90 98C90 112 82 117 68 117C54 117 46 112 46 98Z"
          fill="#D9C8FF"
          stroke="none"
        />
        <ellipse
          cx="50"
          cy="48"
          rx="10"
          ry="5"
          fill="#FFFFFF"
          opacity="0.4"
          stroke="none"
          transform="rotate(-28 50 48)"
        />
      </g>
      <g stroke="none">
        <circle cx="54" cy="64" r="8" fill="#FFFFFF" />
        <circle cx="82" cy="64" r="8" fill="#FFFFFF" />
        <circle cx="55.5" cy="65" r="4.6" fill={INK} />
        <circle cx="83.5" cy="65" r="4.6" fill={INK} />
        <circle cx="57" cy="63" r="1.6" fill="#FFFFFF" />
        <circle cx="85" cy="63" r="1.6" fill="#FFFFFF" />
        <ellipse cx="42" cy="75" rx="5.5" ry="3.6" fill="#FF9FCB" />
        <ellipse cx="94" cy="75" rx="5.5" ry="3.6" fill="#FF9FCB" />
      </g>
      {pose === 'cheer' ? (
        <path
          d="M57 76H79C79 86 74 89 68 89C62 89 57 86 57 76Z"
          fill="#8C2F4B"
          stroke={INK}
          strokeWidth="3"
          strokeLinejoin="round"
        />
      ) : (
        <path d="M60 77C63 83 73 83 76 77" stroke={INK} strokeWidth="3.6" strokeLinecap="round" />
      )}
    </svg>
  );
}

/** Pointing hand used to demonstrate "tap here". */
export function TapHand({ size = 84 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      data-artwork="tap-hand"
    >
      <path
        d="M34 14C34 5 47 5 47 14V44C49 38 60 38 61 46C63 41 73 42 73 50C76 46 84 48 84 55V68C84 84 73 95 58 95H50C40 95 34 90 29 82L15 60C10 51 21 45 27 53L34 62Z"
        fill="#FFFFFF"
        stroke={INK}
        strokeWidth="4.4"
        strokeLinejoin="round"
      />
      <path d="M47 44V56M61 46V57M73 50V59" stroke={INK} strokeWidth="3.6" strokeLinecap="round" />
    </svg>
  );
}
