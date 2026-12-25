export type ShelfStoryItem = {
  id: string;
  kind: "story";
  name: string;
  handle: string;
  excerpt: string;
  meta: string;
  verified: boolean;
  entityType: "author" | "community";
  heightClass: string;
};

export type ShelfArticleItem = {
  id: string;
  kind: "article";
  title: string;
  author: string;
  highlightLine: string;
  readTime: string;
  tone: "manila" | "obsidian" | "tangerine";
  heightClass: string;
};

export type HighlightQuoteOption = {
  id: string;
  excerpt: string;
  contextBefore: string;
  contextAfter: string;
  sourceTitle: string;
  sourceAuthor: string;
  readingTime: string;
};

export type BookStoryChapter = {
  id: "stories" | "articles" | "books" | "community";
  roman: string;
  tabLabel: string;
  heading: string;
  body: string;
  points: string[];
};

export type WorkflowStep = {
  step: string;
  title: string;
  description: string;
};

export type RolePathway = {
  id: "reader" | "creator" | "community";
  label: string;
  title: string;
  description: string;
  points: string[];
  ctaLabel: string;
  ctaKind: "app" | "partner" | "events";
  previewHeading: string;
  previewMeta: string;
  previewItems: { title: string; meta: string; status: string }[];
};

export type LandingFaqItem = {
  id: string;
  question: string;
  answer: string;
};

export const HERO_STORY_ITEMS: ShelfStoryItem[] = [
  {
    id: "shelf-story-1",
    kind: "story",
    name: "Nadia Prasetya",
    handle: "@nadiaprasetya",
    excerpt:
      "Every long essay I finished started as a single rough note shared with readers who cared enough to push back.",
    meta: "Short story",
    verified: true,
    entityType: "author",
    heightClass: "h-[236px] sm:h-[268px]",
  },
  {
    id: "shelf-story-2",
    kind: "story",
    name: "Marginalia Club",
    handle: "@marginaliaclub",
    excerpt:
      "Weekend prompt: share one sentence you highlighted this week that quietly changed how you think.",
    meta: "Discussion",
    verified: true,
    entityType: "community",
    heightClass: "h-[222px] sm:h-[252px]",
  },
];

export const HERO_ARTICLE_ITEMS: ShelfArticleItem[] = [
  {
    id: "shelf-article-1",
    kind: "article",
    title: "Why Slow Reading Still Compounds in a Fast Feed",
    author: "AnzaBook Editorial",
    highlightLine: "Attention grows richer when ideas have room to breathe.",
    readTime: "6 min read",
    tone: "manila",
    heightClass: "h-[246px] sm:h-[282px]",
  },
  {
    id: "shelf-article-2",
    kind: "article",
    title: "From Private Notes to Open Public Goods",
    author: "Raka Pratama",
    highlightLine: "Publish the thought early, refine the argument together.",
    readTime: "5 min read",
    tone: "obsidian",
    heightClass: "h-[232px] sm:h-[264px]",
  },
];

export const BOOK_STORY_CHAPTERS: BookStoryChapter[] = [
  {
    id: "stories",
    roman: "I",
    tabLabel: "Stories",
    heading: "Every public good begins as a spark.",
    body: "Share short reflections, open questions, and reading notes directly on a calm social timeline designed for thoughtful conversation rather than noise.",
    points: [
      "Publish concise stories up to 500 characters in seconds",
      "Track real conversation replies and reader views",
      "Connect everyday observations directly to deeper works",
    ],
  },
  {
    id: "articles",
    roman: "II",
    tabLabel: "Articles & Highlight",
    heading: "Shape fleeting thoughts into essays worth highlighting.",
    body: "Write clean, search-friendly long-form articles from the same studio. Select a sentence below to watch Highlight lift straight onto the Flex Ur Literacy card.",
    points: [
      "Distraction-free editorial canvas for essays and reviews",
      "One-tap Highlight saved privately per reader account",
      "Zero personal email or private data leaked on shared cards",
    ],
  },
  {
    id: "books",
    roman: "III",
    tabLabel: "Digital Books",
    heading: "Full-length books, built beside the conversation.",
    body: "Unlike social note feeds or blogging tools, AnzaBook ships complete chaptered digital books protected by server-enforced access control and five-layer reading protection.",
    points: [
      "Three calm reading surfaces: Manila, Sepia, and Night",
      "Free chapter previews, single purchases, or Nakama access",
      "Synced reading progress across every screen you open",
    ],
  },
  {
    id: "community",
    roman: "IV",
    tabLabel: "Flex Ur Literacy",
    heading: "Flex your literacy. Gather in real spaces.",
    body: "Turn solitary reading into a visible habit. Export quote and session cards with Flex Ur Literacy, support creators through Nakama, and meet fellow readers at local spots.",
    points: [
      "Share reading sessions and highlights as crisp visual cards",
      "Back independent authors directly through Nakama plans",
      "Host book discussions with built-in RSVP and attendance",
    ],
  },
];

export const HIGHLIGHT_QUOTES: HighlightQuoteOption[] = [
  {
    id: "quote-1",
    contextBefore: "Reading habits rarely begin with a grand yearly plan. ",
    excerpt:
      "Reading lasts when one sharp sentence finds another mind ready to discuss it.",
    contextAfter: " Small marginalia quietly pull us into the next chapter.",
    sourceTitle: "Turning Private Notes Into Public Goods",
    sourceAuthor: "AnzaBook Editorial",
    readingTime: "4 min read",
  },
  {
    id: "quote-2",
    contextBefore: "Short posts spark curiosity in real time. ",
    excerpt:
      "An essay asks the question today; a full book gives us room to live inside the answer.",
    contextAfter: " Together they form one continuous path of learning.",
    sourceTitle: "Turning Private Notes Into Public Goods",
    sourceAuthor: "AnzaBook Editorial",
    readingTime: "4 min read",
  },
];

export const SAMPLE_STORY_THREAD = [
  {
    id: "thread-1",
    name: "Nadia Prasetya",
    handle: "@nadiaprasetya",
    timeAgo: "2h ago",
    body: "Just wrapped Chapter 3. One highlighted paragraph sparked a better conversation than any summary thread I read this week.",
    likes: 42,
    replies: 9,
    views: "318 views",
    verified: true,
    entityType: "author" as const,
  },
  {
    id: "thread-2",
    name: "Marginalia Club",
    handle: "@marginaliaclub",
    timeAgo: "1h ago",
    body: "Bringing that exact excerpt into our Saturday circle. Drop your favorite line before Friday night.",
    likes: 19,
    replies: 5,
    views: "146 views",
    verified: true,
    entityType: "community" as const,
  },
];

export const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    step: "01",
    title: "Write & Publish",
    description:
      "Start with a short story, expand into an essay, or release a chaptered digital book.",
  },
  {
    step: "02",
    title: "Read & Highlight",
    description:
      "Read across calm paper themes and save every passage that stays with you.",
  },
  {
    step: "03",
    title: "Flex Ur Literacy",
    description:
      "Share clean quote and session cards with no private data and keep the dialogue open.",
  },
  {
    step: "04",
    title: "Meet Offline",
    description:
      "Carry online discussions into book clubs, libraries, and reading spots anywhere.",
  },
];

export const ROLE_PATHWAYS: RolePathway[] = [
  {
    id: "reader",
    label: "Readers",
    title: "Build a visible, lasting reading habit",
    description:
      "Keep your place across devices, collect personal highlights, and follow authors whose ideas compound over time.",
    points: [
      "Resume the exact chapter from browser or installed web app",
      "Turn any highlighted line into a clean Flex Ur Literacy card",
      "Follow writers, publishers, and reading clubs in one feed",
    ],
    ctaLabel: "Launch App",
    ctaKind: "app",
    previewHeading: "Reading Workspace",
    previewMeta: "In-app snapshot",
    previewItems: [
      {
        title: "Chapter Progress & Sync",
        meta: "Saved automatically per account",
        status: "Synced",
      },
      {
        title: "Saved Highlights",
        meta: "Ready to post or export as a card",
        status: "Private / Share",
      },
      {
        title: "Followed Writers & Feeds",
        meta: "Stories, essays, and new books unified",
        status: "Connected",
      },
    ],
  },
  {
    id: "creator",
    label: "Authors & Publishers",
    title: "Publish openly with full rights control",
    description:
      "Bring your short-form audience, newsletter essays, and protected digital books together in one studio.",
    points: [
      "Choose access per work: free, single purchase, or Nakama",
      "Server-verified access control and five-layer book protection",
      "Track essay reads, story views, and transparent royalty shares",
    ],
    ctaLabel: "Explore Partner Program",
    ctaKind: "partner",
    previewHeading: "Publishing Studio",
    previewMeta: "Unified workflow",
    previewItems: [
      {
        title: "Public Stories & Essays",
        meta: "Discoverable and built for reader reach",
        status: "Open",
      },
      {
        title: "Protected Digital Books",
        meta: "Fail-closed access gating on the server",
        status: "Protected",
      },
      {
        title: "Performance & Royalty View",
        meta: "Calculated from real active reading time",
        status: "Transparent",
      },
    ],
  },
  {
    id: "community",
    label: "Communities",
    title: "Host reading circles without scattered forms",
    description:
      "Turn online book threads into in-person discussions at cafes, libraries, and neighborhood reading rooms.",
    points: [
      "Publish book club events with capped RSVP registration",
      "List a verified community profile in Explore",
      "Connect gatherings directly with curated reading spots",
    ],
    ctaLabel: "Browse Community Events",
    ctaKind: "events",
    previewHeading: "Community Operations",
    previewMeta: "Built for reading clubs",
    previewItems: [
      {
        title: "Capped Event RSVPs",
        meta: "Tied directly to attendee accounts",
        status: "Scheduled",
      },
      {
        title: "Check-in & Attendance",
        meta: "Streamlined host flow on event day",
        status: "Ready",
      },
      {
        title: "Reading Spots Directory",
        meta: "Book cafes, libraries, and quiet spaces",
        status: "Curated",
      },
    ],
  },
];

export const LANDING_FAQS: LandingFaqItem[] = [
  {
    id: "faq-difference",
    question:
      "How is AnzaBook different from social feeds, essay platforms, or e-book stores?",
    answer:
      "Social feeds and blogging apps stop at short notes or essays without full-length books, while e-book stores sell static files with no living conversation. AnzaBook brings short stories, long-form essays with Highlight and Flex Ur Literacy sharing, official chaptered books, and local reading communities into one place.",
  },
  {
    id: "faq-drm",
    question: "How are authors' books and paid essays protected?",
    answer:
      "Access to paid chapters and essays is verified on the server before content is delivered. Protected books add session watermarking and copy deterrence inside the reader, while free essays remain fast, lightweight, and easy to share.",
  },
  {
    id: "faq-write",
    question: "Can anyone start writing short stories and free essays?",
    answer:
      "Yes. Once signed in, anyone can post short stories and publish free essays from the Studio. Publishing chaptered digital books or paid works opens through verified Author or Partner Publisher status.",
  },
  {
    id: "faq-nakama",
    question: "What is included in Nakama membership?",
    answer:
      "Nakama unlocks full access to premium books and essays on 3-, 6-, or 12-month plans, and can also be gifted to another reader. Official pricing is always maintained on the Membership page.",
  },
  {
    id: "faq-pwa",
    question: "Do I need an app store to install AnzaBook?",
    answer:
      "No. AnzaBook is built as a fast web app you can install directly onto your phone or desktop home screen (PWA) from your browser menu, with no store download required.",
  },
];
