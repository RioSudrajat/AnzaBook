export const FEED_TOPIC_ICON_KEYS = [
  "cpu",
  "rocket",
  "lightbulb",
  "book-open",
  "landmark",
  "atom",
  "brain",
  "feather",
  "trending-up",
  "scale",
  "globe",
  "graduation-cap",
  "palette",
  "wallet",
  "clock",
  "heart",
  "film",
  "hash",
] as const;

export type FeedTopicIconKey = (typeof FEED_TOPIC_ICON_KEYS)[number];

export type CuratedFeedTopic = {
  slug: string;
  label: string;
  iconKey: FeedTopicIconKey;
  synonyms: readonly string[];
};

export const CURATED_FEED_TOPICS: readonly CuratedFeedTopic[] = [
  {
    slug: "teknologi",
    label: "Teknologi",
    iconKey: "cpu",
    synonyms: [
      "tech",
      "technology",
      "ai",
      "kecerdasan buatan",
      "software",
      "coding",
      "pemrograman",
    ],
  },
  {
    slug: "startup-bisnis",
    label: "Startup & Bisnis",
    iconKey: "rocket",
    synonyms: [
      "startup",
      "bisnis",
      "business",
      "wirausaha",
      "founder",
      "produk",
      "umkm",
    ],
  },
  {
    slug: "gagasan-esai",
    label: "Gagasan & Esai",
    iconKey: "lightbulb",
    synonyms: [
      "idea",
      "ideas",
      "ide",
      "gagasan",
      "esai",
      "opini",
      "refleksi",
      "pemikiran",
    ],
  },
  {
    slug: "filsafat",
    label: "Filsafat",
    iconKey: "book-open",
    synonyms: [
      "philosophy",
      "stoik",
      "logika",
      "etika",
      "eksistensial",
      "berpikir kritis",
    ],
  },
  {
    slug: "sejarah",
    label: "Sejarah",
    iconKey: "landmark",
    synonyms: ["history", "nusantara", "klasik", "peradaban", "arsip"],
  },
  {
    slug: "sains",
    label: "Sains",
    iconKey: "atom",
    synonyms: [
      "science",
      "fisika",
      "biologi",
      "astronomi",
      "matematika",
      "riset",
    ],
  },
  {
    slug: "psikologi",
    label: "Psikologi",
    iconKey: "brain",
    synonyms: ["psychology", "perilaku", "kognitif", "emosi"],
  },
  {
    slug: "sastra-fiksi",
    label: "Sastra & Fiksi",
    iconKey: "feather",
    synonyms: [
      "sastra",
      "fiksi",
      "novel",
      "puisi",
      "cerpen",
      "horor",
      "misteri",
      "literature",
    ],
  },
  {
    slug: "ekonomi",
    label: "Ekonomi",
    iconKey: "trending-up",
    synonyms: ["economy", "makro", "pasar", "saham", "investasi"],
  },
  {
    slug: "politik-hukum",
    label: "Politik & Hukum",
    iconKey: "scale",
    synonyms: [
      "politik",
      "politics",
      "hukum",
      "kebijakan",
      "demokrasi",
      "geopolitik",
    ],
  },
  {
    slug: "budaya-sosial",
    label: "Budaya & Sosial",
    iconKey: "globe",
    synonyms: ["budaya", "culture", "sosiologi", "antropologi", "masyarakat"],
  },
  {
    slug: "pendidikan",
    label: "Pendidikan",
    iconKey: "graduation-cap",
    synonyms: ["education", "belajar", "literasi", "kampus", "pedagogi"],
  },
  {
    slug: "seni-desain",
    label: "Seni & Desain",
    iconKey: "palette",
    synonyms: ["seni", "art", "desain", "design", "tipografi", "arsitektur"],
  },
  {
    slug: "keuangan",
    label: "Keuangan",
    iconKey: "wallet",
    synonyms: ["finance", "finansial", "uang", "karir"],
  },
  {
    slug: "produktivitas",
    label: "Produktivitas",
    iconKey: "clock",
    synonyms: [
      "productivity",
      "kebiasaan",
      "membaca",
      "manajemen waktu",
      "fokus",
    ],
  },
  {
    slug: "kesehatan-mental",
    label: "Kesehatan Mental",
    iconKey: "heart",
    synonyms: ["mental health", "mindfulness", "kesehatan", "wellbeing"],
  },
  {
    slug: "film-musik",
    label: "Film & Musik",
    iconKey: "film",
    synonyms: ["film", "musik", "sinema", "budaya pop", "entertainment"],
  },
] as const;

export const MAX_PINNED_TIMELINES = 12;
export const MAX_FEED_RULES = 20;

export function normalizeFeedTopicLabel(raw: string): string {
  return raw.trim().replace(/^#+/, "").replace(/\s+/g, " ").trim();
}

export function normalizeFeedTopicSlug(raw: string): string {
  const cleaned = normalizeFeedTopicLabel(raw)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.slice(0, 64);
}

export function extractRuleTerms(raw: string): string[] {
  const tokens = raw
    .toLowerCase()
    .replace(/#/g, " ")
    .replace(/[^a-z0-9_\s-]+/g, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2);
  return [...new Set(tokens)].slice(0, 8);
}

export function findCuratedFeedTopic(
  raw: string,
): CuratedFeedTopic | undefined {
  const label = normalizeFeedTopicLabel(raw).toLowerCase();
  const slug = normalizeFeedTopicSlug(raw);
  if (!label && !slug) return undefined;

  return CURATED_FEED_TOPICS.find(
    (topic) =>
      topic.slug === slug ||
      topic.label.toLowerCase() === label ||
      topic.synonyms.some(
        (syn) => syn === label || normalizeFeedTopicSlug(syn) === slug,
      ),
  );
}
