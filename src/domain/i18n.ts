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
  const d = new Date(isoOrDate);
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

