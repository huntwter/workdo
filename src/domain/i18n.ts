export type SupportedLanguage = 'en' | 'hi';

export const enStrings = {
  appName: 'Workdo',
  tagline: 'Find a Worker. Get the Work Done.',
  customerHomeHeading: 'Get the right professional for every job.',
  searchPlaceholder: 'Search plumber, electrician, AC repair...',
  selectLocation: 'Select location',
  categoriesTitle: 'Service categories',
  popularTitle: 'Popular services',
  nearbyWorkersTitle: 'Nearby professionals',
  recentlyBookedTitle: 'Recently booked',
  activeBookingTitle: 'Active booking',
  upcomingBookingsTitle: 'Upcoming bookings',
  bookNow: 'Book Now',
  requestService: 'Request Service',
  fixedPrice: 'Fixed price',
  quotationBased: 'Quote after inspection',
  currencySymbol: '₹',
} as const;

export const hiStrings: Record<keyof typeof enStrings, string> = {
  appName: 'Workdo',
  tagline: 'कारीगर खोजें, काम पूरा करवाएं।',
  customerHomeHeading: 'हर काम के लिए सही प्रोफेशनल पाएं।',
  searchPlaceholder: 'प्लंबर, इलेक्ट्रीशियन, एसी रिपेयर खोजें...',
  selectLocation: 'स्थान चुनें',
  categoriesTitle: 'सेवा श्रेणियाँ',
  popularTitle: 'लोकप्रिय सेवाएँ',
  nearbyWorkersTitle: 'आस-पास के प्रोफेशनल्स',
  recentlyBookedTitle: 'हाल की बुकिंग',
  activeBookingTitle: 'सक्रिय बुकिंग',
  upcomingBookingsTitle: 'आगामी बुकिंग',
  bookNow: 'अभी बुक करें',
  requestService: 'सेवा अनुरोध भेजें',
  fixedPrice: 'निश्चित मूल्य',
  quotationBased: 'निरीक्षण के बाद कोटेशन',
  currencySymbol: '₹',
};

export const dictionaries: Record<SupportedLanguage, Record<keyof typeof enStrings, string>> = {
  en: enStrings,
  hi: hiStrings,
};

export function t(
  key: keyof typeof enStrings,
  lang: SupportedLanguage = 'en'
): string {
  return dictionaries[lang]?.[key] ?? enStrings[key];
}

export function formatIstDate(isoOrDate: string): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)
    ? new Date(`${isoOrDate}T12:00:00+05:30`)
    : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatIstDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Returns the YYYY-MM-DD calendar date in Asia/Kolkata (UTC+05:30, no DST)
 * independent of the device or JS runtime timezone.
 */
export function getIstDateKey(input: Date | string = new Date()): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return input;
  }
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) {
    return typeof input === 'string' ? input.slice(0, 10) : '';
  }
  const shifted = new Date(d.getTime() + IST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a YYYY-MM-DD date string into a Date anchored at 12:00 PM IST.
 */
export function parseIstDateKey(dateKey: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const parsed = new Date(`${dateKey}T12:00:00+05:30`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Returns a Date anchored at 12:00 PM IST offset by `offsetDays` from `from` in IST.
 */
export function getIstOffsetDate(offsetDays: number, from: Date = new Date()): Date {
  const baseKey = getIstDateKey(from);
  const baseNoon = parseIstDateKey(baseKey) ?? from;
  return new Date(baseNoon.getTime() + offsetDays * DAY_MS);
}

