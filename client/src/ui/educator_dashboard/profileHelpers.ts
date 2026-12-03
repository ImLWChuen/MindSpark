export interface SelectOption {
  value: string;
  label: string;
  keywords?: string;
}

export const GENDER_OPTIONS: SelectOption[] = [
  { value: 'Female', label: 'Female' },
  { value: 'Male', label: 'Male' },
  { value: 'Prefer not to say', label: 'Prefer not to say' },
];

export const TITLE_OPTIONS: SelectOption[] = [
  { value: '', label: 'No title', keywords: 'none' },
  { value: 'Mr.', label: 'Mr.', keywords: 'mister' },
  { value: 'Mrs.', label: 'Mrs.', keywords: 'missus' },
  { value: 'Ms.', label: 'Ms.', keywords: 'miss' },
  { value: 'Dr.', label: 'Dr.', keywords: 'doctor' },
  { value: 'Prof.', label: 'Prof.', keywords: 'professor' },
  { value: 'Cikgu', label: 'Cikgu', keywords: 'teacher' },
  { value: 'Encik', label: 'Encik' },
  { value: 'Puan', label: 'Puan' },
  { value: 'Ir.', label: 'Ir.', keywords: 'engineer' },
  { value: 'Ts.', label: 'Ts.', keywords: 'technologist' },
];

export type TitlePlacement = 'before' | 'after' | 'none';

export function formatDisplayNameWithTitle(
  fullName: string,
  title?: string | null,
  placement?: TitlePlacement | null,
): string {
  const cleanName = fullName.trim();
  const cleanTitle = title?.trim() ?? '';
  if (!cleanTitle || placement === 'none') return cleanName;
  if (placement === 'after') return `${cleanName}, ${cleanTitle}`;
  return `${cleanTitle} ${cleanName}`;
}

export const NATIONALITY_OPTIONS: SelectOption[] = [
  { value: 'Malaysian', label: 'Malaysian', keywords: 'malaysia my' },
  { value: 'Singaporean', label: 'Singaporean', keywords: 'singapore sg' },
  { value: 'Indonesian', label: 'Indonesian', keywords: 'indonesia id' },
  { value: 'Bruneian', label: 'Bruneian', keywords: 'brunei bn' },
  { value: 'Thai', label: 'Thai', keywords: 'thailand th' },
  { value: 'Filipino', label: 'Filipino', keywords: 'philippines ph' },
  { value: 'Vietnamese', label: 'Vietnamese', keywords: 'vietnam vn' },
  { value: 'Indian', label: 'Indian', keywords: 'india in' },
  { value: 'Chinese', label: 'Chinese', keywords: 'china cn' },
  { value: 'Bangladeshi', label: 'Bangladeshi', keywords: 'bangladesh bd' },
  { value: 'Pakistani', label: 'Pakistani', keywords: 'pakistan pk' },
  { value: 'British', label: 'British', keywords: 'united kingdom uk england' },
  { value: 'Australian', label: 'Australian', keywords: 'australia au' },
  { value: 'American', label: 'American', keywords: 'united states usa us' },
  { value: 'Canadian', label: 'Canadian', keywords: 'canada ca' },
  { value: 'Japanese', label: 'Japanese', keywords: 'japan jp' },
  { value: 'South Korean', label: 'South Korean', keywords: 'korea kr' },
  { value: 'Other', label: 'Other' },
];

const LEGACY_NATIONALITY_MAP: Record<string, string> = {
  malaysia: 'Malaysian',
  singapore: 'Singaporean',
  indonesia: 'Indonesian',
  brunei: 'Bruneian',
  thailand: 'Thai',
  philippines: 'Filipino',
  vietnam: 'Vietnamese',
  india: 'Indian',
  china: 'Chinese',
  bangladesh: 'Bangladeshi',
  pakistan: 'Pakistani',
  uk: 'British',
  'united kingdom': 'British',
  australia: 'Australian',
  usa: 'American',
  'united states': 'American',
  canada: 'Canadian',
  japan: 'Japanese',
  'south korea': 'South Korean',
};

export function normalizeNationality(raw?: string | null): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return '';
  const mapped = LEGACY_NATIONALITY_MAP[trimmed.toLowerCase()];
  if (mapped) return mapped;
  const exact = NATIONALITY_OPTIONS.find(
    (opt) => opt.value.toLowerCase() === trimmed.toLowerCase(),
  );
  return exact ? exact.value : trimmed;
}

export function formatDisplayDate(raw?: string | null): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return 'Not set';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(trimmed);
  if (Number.isNaN(date.getTime())) return trimmed;
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export interface PhoneCountry {
  iso: string;
  name: string;
  dialCode: string;
  label: string;
}

export const PHONE_COUNTRIES: PhoneCountry[] = [
  { iso: 'MY', name: 'Malaysia', dialCode: '+60', label: 'Malaysia (+60)' },
  { iso: 'SG', name: 'Singapore', dialCode: '+65', label: 'Singapore (+65)' },
  { iso: 'ID', name: 'Indonesia', dialCode: '+62', label: 'Indonesia (+62)' },
  { iso: 'BN', name: 'Brunei', dialCode: '+673', label: 'Brunei (+673)' },
  { iso: 'TH', name: 'Thailand', dialCode: '+66', label: 'Thailand (+66)' },
  { iso: 'PH', name: 'Philippines', dialCode: '+63', label: 'Philippines (+63)' },
  { iso: 'VN', name: 'Vietnam', dialCode: '+84', label: 'Vietnam (+84)' },
  { iso: 'IN', name: 'India', dialCode: '+91', label: 'India (+91)' },
  { iso: 'CN', name: 'China', dialCode: '+86', label: 'China (+86)' },
  { iso: 'GB', name: 'United Kingdom', dialCode: '+44', label: 'United Kingdom (+44)' },
  { iso: 'AU', name: 'Australia', dialCode: '+61', label: 'Australia (+61)' },
  { iso: 'US', name: 'United States', dialCode: '+1', label: 'United States (+1)' },
];

const SORTED_COUNTRIES_BY_DIAL = [...PHONE_COUNTRIES].sort(
  (a, b) => b.dialCode.length - a.dialCode.length,
);

export function parsePhoneNumber(raw?: string | null): { dialCode: string; localNumber: string } {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) {
    return { dialCode: '+60', localNumber: '' };
  }
  const compact = trimmed.replace(/[\s()-]/g, '');
  if (compact.startsWith('+')) {
    const matched = SORTED_COUNTRIES_BY_DIAL.find((c) => compact.startsWith(c.dialCode));
    if (matched) {
      const rest = trimmed
        .replace(/^\s*/, '')
        .slice(matched.dialCode.length)
        .replace(/^[\s-]+/, '');
      return { dialCode: matched.dialCode, localNumber: rest };
    }
  }
  return { dialCode: '+60', localNumber: trimmed };
}

function formatMalaysianLocal(digits: string): string {
  const clean = digits.startsWith('0') ? digits.slice(1) : digits;
  if (clean.startsWith('1')) {
    if (clean.length === 9) {
      return `${clean.slice(0, 2)}-${clean.slice(2, 5)} ${clean.slice(5)}`;
    }
    if (clean.length === 10) {
      return `${clean.slice(0, 2)}-${clean.slice(2, 6)} ${clean.slice(6)}`;
    }
  }
  if (clean.length === 8) {
    return `${clean.slice(0, 1)}-${clean.slice(1, 4)} ${clean.slice(4)}`;
  }
  if (clean.length === 9) {
    return `${clean.slice(0, 1)}-${clean.slice(1, 5)} ${clean.slice(5)}`;
  }
  return clean;
}

export function formatPhoneForStorage(
  dialCode: string,
  localInput: string,
): { value: string | null; error?: string } {
  const trimmed = localInput.trim();
  if (!trimmed) {
    return { value: null };
  }

  let effectiveDial = dialCode || '+60';
  let local = trimmed;

  if (local.startsWith('+')) {
    const parsed = parsePhoneNumber(local);
    effectiveDial = parsed.dialCode;
    local = parsed.localNumber;
  }

  let digits = local.replace(/\D/g, '');
  if (effectiveDial === '+60' && digits.startsWith('60') && digits.length >= 10) {
    digits = digits.slice(2);
  }
  if (effectiveDial === '+60' && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (digits.length < 7 || digits.length > 15) {
    return {
      value: null,
      error: 'Enter a valid phone number (7–15 digits) or leave blank.',
    };
  }

  if (effectiveDial === '+60' && (digits.length < 8 || digits.length > 10)) {
    return {
      value: null,
      error: 'Malaysian numbers should have 8–10 digits after +60.',
    };
  }

  return { value: `${effectiveDial}${digits}` };
}

export function formatPhoneForDisplay(raw?: string | null): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return 'Not set';
  const { dialCode, localNumber } = parsePhoneNumber(trimmed);
  const digits = localNumber.replace(/\D/g, '');
  if (!digits) return trimmed;
  if (dialCode === '+60') {
    return `+60 ${formatMalaysianLocal(digits)}`;
  }
  return `${dialCode} ${localNumber}`.trim();
}

export interface AddressParts {
  unit: string;
  street: string;
  postcode: string;
  city: string;
  state: string;
  country: string;
}

export interface AddressSuggestion {
  id: string;
  label: string;
  detail: string;
  street: string;
  postcode: string;
  city: string;
  state: string;
  country: string;
}

export function emptyAddressParts(): AddressParts {
  return {
    unit: '',
    street: '',
    postcode: '',
    city: '',
    state: '',
    country: 'Malaysia',
  };
}

export function parseAddressParts(raw?: string | null): AddressParts {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return emptyAddressParts();
  const segments = trimmed
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length >= 3) {
    const last = segments[segments.length - 1];
    const hasCountry = /^(malaysia|singapore|indonesia|brunei|thailand)$/i.test(last);
    const country = hasCountry ? last : 'Malaysia';
    const stateIdx = hasCountry ? segments.length - 2 : segments.length - 1;
    const state = segments[stateIdx] ?? '';
    const citySegment = segments[stateIdx - 1] ?? '';
    const postcodeMatch = /^(\d{5})\s*(.*)$/.exec(citySegment);
    const postcode = postcodeMatch ? postcodeMatch[1] : '';
    const city = postcodeMatch ? postcodeMatch[2].trim() : citySegment;
    const streetParts = segments.slice(0, Math.max(1, stateIdx - 1));
    return {
      unit: '',
      street: streetParts.join(', '),
      postcode,
      city,
      state,
      country,
    };
  }
  return {
    unit: '',
    street: trimmed,
    postcode: '',
    city: '',
    state: '',
    country: 'Malaysia',
  };
}

export function formatAddressParts(parts: AddressParts): string | null {
  const line1 = [parts.unit.trim(), parts.street.trim()].filter(Boolean).join(', ');
  const cityLine = [parts.postcode.trim(), parts.city.trim()].filter(Boolean).join(' ');
  const combined = [line1, cityLine, parts.state.trim(), parts.country.trim()]
    .filter(Boolean)
    .join(', ');
  return combined || null;
}

const FALLBACK_MY_ADDRESSES: AddressSuggestion[] = [
  {
    id: 'my-usm-1',
    label: 'Jalan Universiti, Taman Universiti',
    detail: '11800 Gelugor, Pulau Pinang, Malaysia',
    street: 'Jalan Universiti, Taman Universiti',
    postcode: '11800',
    city: 'Gelugor',
    state: 'Pulau Pinang',
    country: 'Malaysia',
  },
  {
    id: 'my-gelugor-2',
    label: 'Jalan Sultan Azlan Shah, Minden',
    detail: '11700 Gelugor, Pulau Pinang, Malaysia',
    street: 'Jalan Sultan Azlan Shah, Minden',
    postcode: '11700',
    city: 'Gelugor',
    state: 'Pulau Pinang',
    country: 'Malaysia',
  },
  {
    id: 'my-bayan-3',
    label: 'Jalan Tun Dr Awang, Bayan Baru',
    detail: '11900 Bayan Lepas, Pulau Pinang, Malaysia',
    street: 'Jalan Tun Dr Awang, Bayan Baru',
    postcode: '11900',
    city: 'Bayan Lepas',
    state: 'Pulau Pinang',
    country: 'Malaysia',
  },
  {
    id: 'my-kl-4',
    label: 'Jalan Bukit Bintang',
    detail: '55100 Kuala Lumpur, Wilayah Persekutuan Kuala Lumpur, Malaysia',
    street: 'Jalan Bukit Bintang',
    postcode: '55100',
    city: 'Kuala Lumpur',
    state: 'Wilayah Persekutuan Kuala Lumpur',
    country: 'Malaysia',
  },
];

export async function searchMalaysianAddresses(
  query: string,
  signal?: AbortSignal,
): Promise<AddressSuggestion[]> {
  const q = query.trim();
  if (q.length < 3) return [];

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=my&limit=5&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const items = (await res.json()) as Array<{
        place_id?: number | string;
        display_name?: string;
        address?: Record<string, string>;
      }>;
      if (Array.isArray(items) && items.length > 0) {
        return items.map((item, idx) => {
          const addr = item.address ?? {};
          const street =
            [addr.house_number, addr.road, addr.suburb || addr.neighbourhood]
              .filter(Boolean)
              .join(', ') ||
            item.display_name?.split(',').slice(0, 2).join(', ').trim() ||
            q;
          const postcode = addr.postcode ?? '';
          const city = addr.city || addr.town || addr.village || addr.county || '';
          const state = addr.state ?? '';
          const country = addr.country || 'Malaysia';
          return {
            id: String(item.place_id ?? idx),
            label: street,
            detail: [postcode, city, state, country].filter(Boolean).join(', '),
            street,
            postcode,
            city,
            state,
            country,
          };
        });
      }
    }
  } catch {
    // Fall back to local Malaysian suggestions when offline or lookup is unavailable
  }

  const lower = q.toLowerCase();
  return FALLBACK_MY_ADDRESSES.filter(
    (s) =>
      s.label.toLowerCase().includes(lower) ||
      s.detail.toLowerCase().includes(lower) ||
      s.postcode.includes(lower),
  );
}
