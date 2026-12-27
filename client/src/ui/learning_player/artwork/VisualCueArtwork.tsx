import type { ActivityType, DevelopmentalTier } from '@shared/models/index.js';
import { EmotionArtwork } from './EmotionArtwork.js';

type MotifKey =
  | 'apple'
  | 'ball'
  | 'cat'
  | 'dog'
  | 'duck'
  | 'fish'
  | 'frog'
  | 'bird'
  | 'rabbit'
  | 'whale'
  | 'paw'
  | 'book'
  | 'hat'
  | 'banana'
  | 'strawberry'
  | 'lemon'
  | 'orange'
  | 'grapes'
  | 'watermelon'
  | 'mango'
  | 'brinjal'
  | 'cup'
  | 'chair'
  | 'shoe'
  | 'socks'
  | 'shirt'
  | 'toothbrush'
  | 'soap'
  | 'towel'
  | 'pencil'
  | 'crayon'
  | 'car'
  | 'bus'
  | 'bike'
  | 'train'
  | 'sun'
  | 'moon'
  | 'star'
  | 'heart'
  | 'flower'
  | 'tree'
  | 'leaf'
  | 'rain'
  | 'ice'
  | 'circle'
  | 'square'
  | 'triangle'
  | 'diamond'
  | 'happy'
  | 'sad'
  | 'calm'
  | 'tired'
  | 'surprised'
  | 'angry'
  | 'help'
  | 'break'
  | 'check'
  | 'money'
  | 'clock'
  | 'ruler'
  | 'shield'
  | 'laptop'
  | 'headphones'
  | 'laundry';

const EMOJI_TO_MOTIF: Record<string, MotifKey> = {
  '🍎': 'apple',
  '⚽': 'ball',
  '🐱': 'cat',
  '🐶': 'dog',
  '🦆': 'duck',
  '🐟': 'fish',
  '🐸': 'frog',
  '🐦': 'bird',
  '🐇': 'rabbit',
  '🐳': 'whale',
  '🐾': 'paw',
  '📖': 'book',
  '📘': 'book',
  '📚': 'book',
  '📓': 'book',
  '🧢': 'hat',
  '🍌': 'banana',
  '🍓': 'strawberry',
  '🍋': 'lemon',
  '🍊': 'orange',
  '🍇': 'grapes',
  '🍉': 'watermelon',
  '🥭': 'mango',
  '🍆': 'brinjal',
  '🥤': 'cup',
  '💧': 'cup',
  '🪑': 'chair',
  '👟': 'shoe',
  '🧦': 'socks',
  '👕': 'shirt',
  '🧥': 'shirt',
  '🪥': 'toothbrush',
  '🧼': 'soap',
  '🧻': 'towel',
  '✏️': 'pencil',
  '🖍️': 'crayon',
  '🚗': 'car',
  '🚌': 'bus',
  '🚲': 'bike',
  '🚆': 'train',
  '☀️': 'sun',
  '🌙': 'moon',
  '⭐': 'star',
  '💙': 'heart',
  '🌸': 'flower',
  '🌳': 'tree',
  '🍃': 'leaf',
  '🌧️': 'rain',
  '☁️': 'rain',
  '🧊': 'ice',
  '🔵': 'circle',
  '🟢': 'circle',
  '🟥': 'square',
  '🟨': 'square',
  '🟩': 'square',
  '🔺': 'triangle',
  '🔷': 'diamond',
  '🔹': 'diamond',
  '😊': 'happy',
  '😢': 'sad',
  '😌': 'calm',
  '😴': 'tired',
  '😮': 'surprised',
  '😠': 'angry',
  '🙋': 'help',
  '🤝': 'help',
  '⏸️': 'break',
  '✅': 'check',
  '💵': 'money',
  '🪙': 'money',
  '🕙': 'clock',
  '📏': 'ruler',
  '🔒': 'shield',
  '🔐': 'shield',
  '💻': 'laptop',
  '🎧': 'headphones',
  '🧺': 'laundry',
};

function inferMotif(visualSymbol?: string, label?: string): MotifKey | null {
  if (visualSymbol) {
    const trimmed = visualSymbol.trim();
    if (EMOJI_TO_MOTIF[trimmed]) return EMOJI_TO_MOTIF[trimmed];
    for (const [emoji, key] of Object.entries(EMOJI_TO_MOTIF)) {
      if (trimmed.includes(emoji)) return key;
    }
  }
  const lower = (label ?? '').toLowerCase();
  if (!lower) return null;
  if (lower.includes('apple')) return 'apple';
  if (lower.includes('ball')) return 'ball';
  if (lower.includes('rabbit')) return 'rabbit';
  if (lower.includes('cat')) return 'cat';
  if (lower.includes('dog')) return 'dog';
  if (lower.includes('duck')) return 'duck';
  if (lower.includes('fish')) return 'fish';
  if (lower.includes('frog')) return 'frog';
  if (lower.includes('whale')) return 'whale';
  if (lower.includes('book') || lower.includes('notebook') || lower.includes('library'))
    return 'book';
  if (lower.includes('hat') || lower.includes('cap')) return 'hat';
  if (lower.includes('banana')) return 'banana';
  if (lower.includes('strawberry')) return 'strawberry';
  if (lower.includes('lemon')) return 'lemon';
  if (lower.includes('orange')) return 'orange';
  if (lower.includes('grape')) return 'grapes';
  if (lower.includes('watermelon')) return 'watermelon';
  if (lower.includes('mango')) return 'mango';
  if (lower.includes('brinjal')) return 'brinjal';
  if (lower.includes('cup') || lower.includes('drink') || lower.includes('water')) return 'cup';
  if (lower.includes('chair')) return 'chair';
  if (lower.includes('shoe')) return 'shoe';
  if (lower.includes('sock')) return 'socks';
  if (lower.includes('pyjama') || lower.includes('jersey') || lower.includes('shirt'))
    return 'shirt';
  if (lower.includes('toothbrush')) return 'toothbrush';
  if (lower.includes('wash') || lower.includes('soap')) return 'soap';
  if (lower.includes('towel')) return 'towel';
  if (lower.includes('pencil')) return 'pencil';
  if (lower.includes('crayon') || lower.includes('marker')) return 'crayon';
  if (lower.includes('bus')) return 'bus';
  if (lower.includes('bike')) return 'bike';
  if (lower.includes('train')) return 'train';
  if (lower.includes('car')) return 'car';
  if (lower.includes('moon')) return 'moon';
  if (lower.includes('sun')) return 'sun';
  if (lower.includes('star')) return 'star';
  if (lower.includes('heart')) return 'heart';
  if (lower.includes('flower')) return 'flower';
  if (lower.includes('tree')) return 'tree';
  if (lower.includes('leaf')) return 'leaf';
  if (lower.includes('rain')) return 'rain';
  if (lower.includes('ice')) return 'ice';
  if (lower.includes('circle')) return 'circle';
  if (lower.includes('square')) return 'square';
  if (lower.includes('triangle')) return 'triangle';
  if (lower.includes('diamond')) return 'diamond';
  if (lower === 'happy') return 'happy';
  if (lower === 'sad') return 'sad';
  if (lower === 'calm') return 'calm';
  if (lower === 'tired' || lower === 'sleepy' || lower === 'sleep') return 'tired';
  if (lower === 'surprised') return 'surprised';
  if (lower === 'angry') return 'angry';
  if (lower.includes('help')) return 'help';
  if (lower.includes('break')) return 'break';
  return null;
}

function MotifIllustration({
  motif,
  size = 56,
  colorHex,
}: {
  motif: MotifKey;
  size?: number;
  colorHex?: string;
}) {
  if (motif === 'happy') return <EmotionArtwork mood="HAPPY" size={size} />;
  if (motif === 'calm') return <EmotionArtwork mood="CALM" size={size} />;
  if (motif === 'tired') return <EmotionArtwork mood="TIRED" size={size} />;
  if (motif === 'break') return <EmotionArtwork mood="NEED_A_BREAK" size={size} />;

  const fillAccent = colorHex || '#2563EB';

  switch (motif) {
    case 'apple':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FEE2E2" />
          <path d="M32 14C34 10 38 9 41 11C39 14 36 16 32 16Z" fill="#22C55E" />
          <path d="M32 12V19" stroke="#78350F" strokeWidth="2.6" strokeLinecap="round" />
          <path
            d="M32 20C25 18 17 24 18 35C19 45 25 51 32 49C39 51 45 45 46 35C47 24 39 18 32 20Z"
            fill="#EF4444"
          />
          <ellipse
            cx="25"
            cy="29"
            rx="3"
            ry="6"
            transform="rotate(-18 25 29)"
            fill="#FCA5A5"
            opacity="0.65"
          />
        </svg>
      );
    case 'ball':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#DBEAFE" />
          <circle cx="32" cy="32" r="20" fill="#FFFFFF" stroke="#1E293B" strokeWidth="2.5" />
          <polygon points="32,24 39,29 36,37 28,37 25,29" fill="#1E293B" />
          <path
            d="M32 12V24M50 26L39 29M44 48L36 37M20 48L28 37M14 26L25 29"
            stroke="#1E293B"
            strokeWidth="2.2"
          />
        </svg>
      );
    case 'rabbit':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FCE7F3" />
          <ellipse
            cx="25"
            cy="19"
            rx="4.5"
            ry="11"
            fill="#F8FAFC"
            stroke="#94A3B8"
            strokeWidth="2"
          />
          <ellipse
            cx="39"
            cy="19"
            rx="4.5"
            ry="11"
            fill="#F8FAFC"
            stroke="#94A3B8"
            strokeWidth="2"
          />
          <ellipse cx="25" cy="20" rx="2" ry="6.5" fill="#F9A8D4" />
          <ellipse cx="39" cy="20" rx="2" ry="6.5" fill="#F9A8D4" />
          <circle cx="32" cy="38" r="15" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="2" />
          <circle cx="26.5" cy="36" r="2.2" fill="#1E293B" />
          <circle cx="37.5" cy="36" r="2.2" fill="#1E293B" />
          <ellipse cx="32" cy="40.5" rx="2.6" ry="1.8" fill="#EC4899" />
          <path
            d="M29 44C30.8 45.5 33.2 45.5 35 44"
            stroke="#475569"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'cat':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FEF3C7" />
          <path
            d="M18 28L20 15L30 22H34L44 15L46 28V36C46 44 40 49 32 49C24 49 18 44 18 36V28Z"
            fill="#F59E0B"
          />
          <circle cx="26" cy="34" r="2.3" fill="#1E293B" />
          <circle cx="38" cy="34" r="2.3" fill="#1E293B" />
          <polygon points="32,37 29.5,40 34.5,40" fill="#92400E" />
          <path
            d="M14 37H21M43 37H50M15 41H21M43 41H49"
            stroke="#78350F"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'dog':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FFEDD5" />
          <ellipse cx="17" cy="31" rx="5.5" ry="11" fill="#9A3412" />
          <ellipse cx="47" cy="31" rx="5.5" ry="11" fill="#9A3412" />
          <circle cx="32" cy="35" r="15" fill="#D97706" />
          <ellipse cx="32" cy="40" rx="7.5" ry="6" fill="#FDE68A" />
          <circle cx="26" cy="32" r="2.2" fill="#1E293B" />
          <circle cx="38" cy="32" r="2.2" fill="#1E293B" />
          <ellipse cx="32" cy="38" rx="3" ry="2.2" fill="#1E293B" />
        </svg>
      );
    case 'duck':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#E0F2FE" />
          <ellipse cx="30" cy="41" rx="14" ry="9" fill="#FACC15" />
          <circle cx="39" cy="27" r="9" fill="#FACC15" />
          <path d="M47 26H54C54 29.5 51 31 47 30V26Z" fill="#F97316" />
          <circle cx="41" cy="25" r="2" fill="#1E293B" />
        </svg>
      );
    case 'fish':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#E0F2FE" />
          <path d="M14 23L24 32L14 41V23Z" fill="#0284C7" />
          <ellipse cx="36" cy="32" rx="15" ry="10.5" fill="#38BDF8" />
          <circle cx="43" cy="29.5" r="2.2" fill="#0F172A" />
          <path
            d="M32 26C35 29 35 35 32 38"
            stroke="#0369A1"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'frog':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#DCFCE7" />
          <circle cx="23" cy="24" r="6" fill="#22C55E" />
          <circle cx="41" cy="24" r="6" fill="#22C55E" />
          <circle cx="23" cy="24" r="2.5" fill="#0F172A" />
          <circle cx="41" cy="24" r="2.5" fill="#0F172A" />
          <ellipse cx="32" cy="38" rx="16" ry="11" fill="#16A34A" />
          <path
            d="M24 39C27 43 37 43 40 39"
            stroke="#052E16"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'paw':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#EDE9FE" />
          <ellipse cx="32" cy="39" rx="11" ry="9" fill="#6D28D9" />
          <circle cx="20" cy="27" r="4.5" fill="#7C3AED" />
          <circle cx="28" cy="21" r="4.5" fill="#7C3AED" />
          <circle cx="37" cy="21" r="4.5" fill="#7C3AED" />
          <circle cx="44" cy="27" r="4.5" fill="#7C3AED" />
        </svg>
      );
    case 'book':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#DBEAFE" />
          <path
            d="M14 21C20 19 27 20 32 23C37 20 44 19 50 21V45C44 43 37 44 32 47C27 44 20 43 14 45V21Z"
            fill="#FFFFFF"
            stroke="#2563EB"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <path d="M32 23V47" stroke="#2563EB" strokeWidth="2.4" />
          <path
            d="M19 28H27M19 34H27M37 28H45M37 34H45"
            stroke="#93C5FD"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'hat':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#DBEAFE" />
          <path d="M17 37C17 26.5 23.7 20 32 20C40.3 20 47 26.5 47 37H17Z" fill="#2563EB" />
          <path d="M14 37H52C52 41 47 43 40 43H18C15 43 14 40 14 37Z" fill="#1D4ED8" />
          <circle cx="32" cy="19" r="2.8" fill="#60A5FA" />
        </svg>
      );
    case 'banana':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FEF9C3" />
          <path
            d="M19 42C29 44 41 36 45 20C48 25 48 36 40 43C33 49 23 48 19 42Z"
            fill="#FACC15"
            stroke="#CA8A04"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'strawberry':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FFE4E6" />
          <path d="M21 25C21 20 43 20 43 25C43 37 37 48 32 49C27 48 21 37 21 25Z" fill="#E11D48" />
          <path d="M24 22L32 16L40 22L32 25L24 22Z" fill="#16A34A" />
          <circle cx="28" cy="31" r="1.4" fill="#FEF08A" />
          <circle cx="35" cy="33" r="1.4" fill="#FEF08A" />
          <circle cx="31" cy="40" r="1.4" fill="#FEF08A" />
        </svg>
      );
    case 'lemon':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FEF9C3" />
          <ellipse
            cx="32"
            cy="34"
            rx="16"
            ry="12"
            transform="rotate(-18 32 34)"
            fill="#FACC15"
            stroke="#CA8A04"
            strokeWidth="2.2"
          />
          <path d="M35 19C38 15 43 15 45 18C42 21 38 21 35 19Z" fill="#16A34A" />
        </svg>
      );
    case 'orange':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FFEDD5" />
          <circle cx="32" cy="35" r="16" fill="#F97316" />
          <path d="M32 19C35 14 40 14 42 17C39 20 35 20 32 19Z" fill="#16A34A" />
          <ellipse cx="26" cy="30" rx="3" ry="5" fill="#FDBA74" opacity="0.6" />
        </svg>
      );
    case 'grapes':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#F3E8FF" />
          <path d="M32 15V22" stroke="#16A34A" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="26" cy="27" r="5" fill="#7C3AED" />
          <circle cx="38" cy="27" r="5" fill="#7C3AED" />
          <circle cx="32" cy="33" r="5" fill="#8B5CF6" />
          <circle cx="24" cy="35" r="4.8" fill="#7C3AED" />
          <circle cx="40" cy="35" r="4.8" fill="#7C3AED" />
          <circle cx="32" cy="43" r="5" fill="#6D28D9" />
        </svg>
      );
    case 'cup':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#E0F2FE" />
          <path
            d="M21 22H43L40 48H24L21 22Z"
            fill="#38BDF8"
            stroke="#0284C7"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M35 14L33 22" stroke="#F97316" strokeWidth="3" strokeLinecap="round" />
          <ellipse cx="32" cy="22" rx="11" ry="2.5" fill="#BAE6FD" />
        </svg>
      );
    case 'chair':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FEF3C7" />
          <rect x="21" y="16" width="22" height="15" rx="3" fill="#B45309" />
          <rect x="19" y="33" width="26" height="6" rx="2.5" fill="#D97706" />
          <path d="M22 39V49M42 39V49" stroke="#92400E" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      );
    case 'star':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FEF9C3" />
          <path
            d="M32 14L37.4 25L49.5 26.8L40.8 35.3L42.8 47.4L32 41.7L21.2 47.4L23.2 35.3L14.5 26.8L26.6 25L32 14Z"
            fill="#FACC15"
            stroke="#CA8A04"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'heart':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#DBEAFE" />
          <path
            d="M32 48C32 48 16 38 16 26.5C16 21 20 17.5 24.8 17.5C28.2 17.5 30.8 19.6 32 22C33.2 19.6 35.8 17.5 39.2 17.5C44 17.5 48 21 48 26.5C48 38 32 48 32 48Z"
            fill={colorHex || '#2563EB'}
          />
        </svg>
      );
    case 'moon':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#EEF2FF" />
          <path
            d="M39 18C31 20 26 28 28 36C30 44 38 48 45 45C38 50 27 49 21 42C15 35 16 24 23 18C28 14 34 15 39 18Z"
            fill="#F59E0B"
          />
        </svg>
      );
    case 'sun':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FEF3C7" />
          <circle cx="32" cy="32" r="12" fill="#F59E0B" />
          <path
            d="M32 12V16M32 48V52M12 32H16M48 32H52M18 18L21 21M43 43L46 46M46 18L43 21M21 43L18 46"
            stroke="#F59E0B"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'flower':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FCE7F3" />
          <circle cx="32" cy="21" r="7" fill="#F472B6" />
          <circle cx="32" cy="43" r="7" fill="#F472B6" />
          <circle cx="21" cy="32" r="7" fill="#F472B6" />
          <circle cx="43" cy="32" r="7" fill="#F472B6" />
          <circle cx="32" cy="32" r="7" fill="#FACC15" />
        </svg>
      );
    case 'tree':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#DCFCE7" />
          <rect x="28.5" y="37" width="7" height="14" rx="2" fill="#92400E" />
          <circle cx="32" cy="27" r="14" fill="#16A34A" />
          <circle cx="24" cy="31" r="8" fill="#22C55E" />
          <circle cx="40" cy="31" r="8" fill="#22C55E" />
        </svg>
      );
    case 'leaf':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#DCFCE7" />
          <path d="M18 44C18 27 30 16 46 18C48 34 37 46 18 44Z" fill="#16A34A" />
          <path d="M18 44L41 23" stroke="#BBF7D0" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'circle':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#F1F5F9" />
          <circle cx="32" cy="32" r="18" fill={fillAccent} />
          <ellipse cx="26" cy="24" rx="5" ry="3" fill="#FFFFFF" opacity="0.35" />
        </svg>
      );
    case 'square':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#F1F5F9" />
          <rect x="16" y="16" width="32" height="32" rx="6" fill={colorHex || '#DC2626'} />
          <rect x="20" y="20" width="12" height="4" rx="2" fill="#FFFFFF" opacity="0.3" />
        </svg>
      );
    case 'triangle':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#F1F5F9" />
          <path d="M32 15L49 46H15L32 15Z" fill={colorHex || '#DC2626'} strokeLinejoin="round" />
        </svg>
      );
    case 'diamond':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#F1F5F9" />
          <polygon points="32,13 50,32 32,51 14,32" fill={fillAccent} />
        </svg>
      );
    case 'sad':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#DBEAFE" />
          <circle cx="32" cy="33" r="18" fill="#93C5FD" />
          <circle cx="26" cy="30" r="2.2" fill="#1E3A8A" />
          <circle cx="38" cy="30" r="2.2" fill="#1E3A8A" />
          <path
            d="M26 41C28.5 38 35.5 38 38 41"
            stroke="#1E3A8A"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M41 35C41 35 43.5 38.5 43.5 40C43.5 41.4 42.4 42.5 41 42.5C39.6 42.5 38.5 41.4 38.5 40C38.5 38.5 41 35 41 35Z"
            fill="#2563EB"
          />
        </svg>
      );
    case 'surprised':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FEF3C7" />
          <circle cx="32" cy="33" r="18" fill="#FCD34D" />
          <circle cx="25.5" cy="29.5" r="2.8" fill="#78350F" />
          <circle cx="38.5" cy="29.5" r="2.8" fill="#78350F" />
          <ellipse cx="32" cy="40.5" rx="4.2" ry="5" fill="#78350F" />
        </svg>
      );
    case 'angry':
      return <EmotionArtwork mood="FRUSTRATED" size={size} />;
    case 'bus':
    case 'car':
    case 'bike':
    case 'train':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#E0F2FE" />
          <rect
            x="14"
            y="23"
            width="36"
            height="19"
            rx="5"
            fill={motif === 'bus' ? '#F59E0B' : '#2563EB'}
          />
          <rect x="19" y="27" width="11" height="7" rx="2" fill="#E0F2FE" />
          <rect x="34" y="27" width="11" height="7" rx="2" fill="#E0F2FE" />
          <circle cx="23" cy="44" r="4.5" fill="#1E293B" />
          <circle cx="41" cy="44" r="4.5" fill="#1E293B" />
        </svg>
      );
    case 'money':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#DCFCE7" />
          <rect
            x="13"
            y="22"
            width="38"
            height="22"
            rx="5"
            fill="#10B981"
            stroke="#047857"
            strokeWidth="2.2"
          />
          <circle cx="32" cy="33" r="6" fill="#A7F3D0" />
          <text x="32" y="36.5" textAnchor="middle" fontSize="9" fontWeight="800" fill="#065F46">
            RM
          </text>
        </svg>
      );
    case 'clock':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#E0F2FE" />
          <circle cx="32" cy="32" r="18" fill="#FFFFFF" stroke="#0284C7" strokeWidth="3" />
          <path
            d="M32 22V32L39 36"
            stroke="#0F172A"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="32" r="2.5" fill="#0284C7" />
        </svg>
      );
    case 'shield':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#DBEAFE" />
          <path
            d="M32 14L47 20V33C47 42 40.5 48.5 32 52C23.5 48.5 17 42 17 33V20L32 14Z"
            fill="#2563EB"
          />
          <path
            d="M26 33L30 37L39 28"
            stroke="#FFFFFF"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="var(--lp-accent-soft, #EAF2FF)" />
          <rect x="19" y="19" width="26" height="26" rx="8" fill={fillAccent} opacity="0.9" />
          <circle cx="32" cy="32" r="6" fill="#FFFFFF" opacity="0.85" />
        </svg>
      );
  }
}

export interface OptionArtworkProps {
  visualSymbol?: string;
  label: string;
  colorHex?: string;
  size?: number;
}

/**
 * Renders a crisp bespoke SVG illustration for an answer card whenever a visual
 * cue is associated with the option, replacing raw system emojis cleanly.
 */
export function OptionArtwork({ visualSymbol, label, colorHex, size = 56 }: OptionArtworkProps) {
  const motif = inferMotif(visualSymbol, label);
  if (motif) {
    return (
      <span style={{ display: 'inline-flex' }} data-artwork={`option-${motif}`}>
        <MotifIllustration motif={motif} size={size} colorHex={colorHex} />
      </span>
    );
  }
  if (colorHex) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        data-artwork="option-color-swatch"
      >
        <circle cx="32" cy="32" r="24" fill={colorHex} />
        <ellipse cx="25" cy="24" rx="6" ry="3.5" fill="#FFFFFF" opacity="0.32" />
      </svg>
    );
  }
  return null;
}

export interface PromptVisualStageProps {
  promptVisual: string;
  activityType: ActivityType;
  tier: DevelopmentalTier;
}

/**
 * Renders the central question visual cue:
 * - Multi-symbol counting or pattern rows (e.g. "⭐ ⭐", "🔵 🟥 🔵 ❓") render as
 *   cohesive rows of crisp vector illustrations.
 * - Single visual symbols (e.g. "🐾", "😊", "🔵") render as a prominent studio medallion.
 * - Text/math/secondary notices (e.g. "RM20 - RM7", "STAFF ONLY", "A") render in a
 *   clean, high-clarity typographic card appropriate for the learner's age.
 */
export function PromptVisualStage({ promptVisual, activityType, tier }: PromptVisualStageProps) {
  const trimmed = promptVisual.trim();
  const tokens = trimmed.split(/\s+/).filter(Boolean);

  // Check if tokens represent a counting/pattern sequence of known emoji motifs
  const matchedTokens = tokens.map((tok) => ({
    tok,
    motif: EMOJI_TO_MOTIF[tok] ?? null,
    isQuestionMark: tok === '❓' || tok === '?',
  }));
  const motifCount = matchedTokens.filter((t) => t.motif !== null).length;

  if (motifCount > 0 && motifCount >= tokens.length - 1 && tokens.length <= 10) {
    const iconSize = tokens.length === 1 ? 76 : tokens.length <= 4 ? 54 : 42;
    return (
      <div
        className={`lp-visual-stage lp-visual-stage--artwork lp-visual-${activityType.toLowerCase()}`}
        aria-hidden="true"
      >
        {matchedTokens.map((item, idx) =>
          item.motif ? (
            <MotifIllustration key={`${item.tok}-${idx}`} motif={item.motif} size={iconSize} />
          ) : item.isQuestionMark ? (
            <span key={`q-${idx}`} className="lp-visual-mystery-slot">
              ?
            </span>
          ) : (
            <span key={`t-${idx}`} className="lp-visual-inline-text">
              {item.tok}
            </span>
          ),
        )}
      </div>
    );
  }

  // Clean typographic cue card (letters, math expressions, secondary forms/timetables)
  return (
    <div
      className={`lp-visual-stage lp-visual-stage--text lp-visual-${activityType.toLowerCase()}`}
      data-tier={tier}
      aria-hidden="true"
    >
      <span className="lp-visual-cue-text">{trimmed}</span>
    </div>
  );
}
