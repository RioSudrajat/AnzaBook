// The JSON contract between the API and the web app. Timestamps cross the wire
// as ISO strings, so these are the shapes the browser actually receives.
import type { EventTheme, MeetingPlatform } from "../validators/community";
import type {
  SpotCategory,
  SpotNoiseLevel,
  SpotPriceRange,
  SpotReportReason,
  SpotReviewTag,
  SpotSource,
  SpotStatus,
  SpotVerifiedBadge,
} from "../validators/spots";

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details?: { field: string; message: string }[];
  };
};

export type PageMeta = {
  limit: number;
  offset: number;
  hasMore: boolean;
  total?: number;
};

export type Paginated<T> = { data: T[]; meta: PageMeta };

export type DataResponse<T> = { data: T };

// ---------------- AnzaBook DTOs ---------------- //

export type BookDistributionModel =
  "free_open" | "nakama_subscription" | "single_purchase";
export type ManuscriptSourceLanguage = "id" | "en";
export type ManuscriptTargetAudience =
  "general" | "young_adult" | "mature_academic";
export type AuthorStatus = "none" | "pending" | "verified" | "rejected";
export type AccessTier = "free" | "premium";
export type EditionTier =
  "rakyat_economy" | "standard_trade" | "kolektor_hardcover";
export type PartnerType =
  "gramedia" | "togamas" | "pos_indonesia" | "komunitas";
export type ShelfStatus = "want_to_read" | "reading" | "finished" | "abandoned";
export type ReadingMode = "full" | "blueprint" | "audio";
export type HighlightColor = "yellow" | "green" | "coral" | "blue";

export type QuoteTemplate =
  | "photo_blur"
  | "accent_solid"
  | "clean_paper"
  | "book_cover"
  | "furrow_paper"
  | "night_stabilo"
  | "cover_tint";

export type SessionTemplate =
  "cover_trail" | "photo_overlay" | "transparent_sticker" | "literary_index";

export type CardAspect = "square" | "portrait" | "story" | "4:3";

export type QuotePostConfig = {
  template: QuoteTemplate;
  aspect: CardAspect;
  alignment: "left" | "center";
  includeNote: boolean;
};

export type SessionPostConfig = {
  template: SessionTemplate;
  aspect: CardAspect;
  showWpm: boolean;
  showDuration: boolean;
  showPages: boolean;
  stickerInk?: "light" | "dark";
};

export type BookPrintEditionDto = {
  id: string;
  bookId: string;
  tier: EditionTier;
  tierName: string;
  paperType: string;
  coverType: string;
  bindingType: string;
  priceIdr: number;
  traditionalStorePriceIdr: number;
  savingsPercent: number;
  weightGrams: number;
  inStock: boolean;
};

export type StoreStockItemDto = {
  id: string;
  branchName: string;
  partnerType: PartnerType;
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  phone?: string | null;
  rakyatStock: number;
  standardStock: number;
  lastStockCheck: string;
};

export type BookSummaryDto = {
  id: string;
  slug: string;
  title: string;
  author: string;
  authorAvatar: string | null;
  editor: string | null;
  editorAvatar: string | null;
  coverUrl: string;
  coverColor: string;
  synopsis: string;
  bulletinExcerpt: string | null;
  publishedYear: number;
  pageCount: number;
  totalChapters: number;
  readingMinutes: number;
  audioDurationMinutes: number;
  digitalPolicy: BookDistributionModel;
  accessTier: AccessTier;
  hasPhysical: boolean;
  isWeeklyBulletin: boolean;
  rakyatPriceIdr: number;
  standardPriceIdr: number;
  ratingAvg: number;
  ratingCount: number;
  readCount: number;
  shareCount: number;
  availableLanguages: string[];
  categories: string[];
  collectionName: string | null;
  genres: string[];
  publisherId?: string | null;
  publisherSlug?: string | null;
  publisherName?: string | null;
  publisherLogoUrl?: string | null;
  authorUserId?: string | null;
  authorUsername?: string | null;
  digitalPriceIdr?: number | null;
  authorRoyaltyShareBps?: number | null;
  isArchived?: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export type BookDetailDto = BookSummaryDto & {
  chapters: BookChapterSummaryDto[];
  editions: BookPrintEditionDto[];
  storeStocks: StoreStockItemDto[];
  hasClaimedDigital: boolean;
  hasPurchasedDigital?: boolean;
  checkoutAvailable?: boolean;
  totalShelved: number;
  upcomingEvents?: CommunityEventSummaryDto[];
};

export type BookChapterSummaryDto = {
  id: string;
  chapterNumber: number;
  title: string;
  isSample: boolean;
  wordCount?: number;
};

export type BookReaderChapterDto = {
  id: string;
  chapterNumber: number;
  title: string;
  contentId: string;
  contentEn: string | null;
  blueprintContent: string;
  audioUrl: string | null;
  audioDurationSeconds: number | null;
  fullWordCount?: number;
  isPreviewTruncated?: boolean;
};

export type BookReaderPayloadDto = {
  book: BookSummaryDto;
  mode: ReadingMode;
  currentChapter: BookReaderChapterDto;
  chapters?: BookReaderChapterDto[];
  allChapters: BookChapterSummaryDto[];
  hasFullAccess: boolean;
  accessExpiresAt: string | null;
  hasEventSampleAccess?: boolean;
};

export type ReadingSessionDto = {
  id: string;
  bookId: string;
  bookTitle: string;
  bookCoverUrl?: string | null;
  title?: string | null;
  pagesRead: number;
  wordsRead?: number | null;
  durationSeconds: number;
  avgWpm: number;
  mode: ReadingMode;
  startProgressPercent?: number | null;
  endProgressPercent?: number | null;
  startChapterNumber?: number | null;
  endChapterNumber?: number | null;
  highlightsCount?: number;
  isValidForRoyalty?: boolean;
  isPosted?: boolean;
  note?: string | null;
  postConfig?: SessionPostConfig | null;
  postedAt?: string | null;
  createdAt: string;
};

export type ReadingTelemetrySummaryDto = {
  totalMinutesRead: number;
  totalPagesRead: number;
  currentStreakDays: number;
  booksCompleted: number;
  avgWpm: number;
};

export type ShelfItemDto = {
  id: string;
  bookId: string;
  book: BookSummaryDto;
  shelfStatus: ShelfStatus;
  favorite: boolean;
  progressPercent: number;
  previewProgressPercent?: number | null;
  previewBookPercent?: number | null;
  updatedAt: string;
};

export type BookReviewDto = {
  id: string;
  bookId: string;
  userName: string;
  userRole: string;
  rating: number;
  content: string;
  editionTierReviewed: string;
  createdAt: string;
};

export type ParagraphCommentDto = {
  id: string;
  chapterId: string;
  paragraphIndex: number;
  userName: string;
  content: string;
  createdAt: string;
};

export type BookHighlightDto = {
  id: string;
  userId: string;
  bookId: string;
  bookSlug?: string;
  bookTitle?: string;
  bookAuthor?: string;
  bookCoverUrl?: string | null;
  bookCoverColor?: string | null;
  bookPublishedYear?: number | null;
  bookGenres?: string[];
  bookPageCount?: number | null;
  chapterId: string | null;
  chapterNumber: number;
  pageNumber: number;
  selectedText: string;
  color: HighlightColor;
  note: string | null;
  postCaption?: string | null;
  postConfig?: QuotePostConfig | null;
  isPosted?: boolean;
  postedAt?: string | null;
  createdAt: string;
};

export type ReadingProgressDto = {
  bookId: string;
  lastChapterId: string | null;
  lastChapterNumber: number;
  lastPageNumber: number;
  lastScrollPercent: number;
  lastParagraphIndex: number | null;
  layout: "scroll" | "slide" | null;
  capturedAt: number;
  updatedAt: string;
};

export type ReadingProgressScope = "full" | "preview";

export type AuthorSummaryDto = {
  name: string;
  avatarUrl: string | null;
  bookCount: number;
};

export type CollectionSummaryDto = {
  name: string;
  slug: string;
  bookCount: number;
  coverUrl?: string;
};

// ---------------- Community Calendars & Events DTOs ---------------- //

export type LocationSuggestionDto = {
  id: string;
  name: string;
  address: string;
  city: string;
  district?: string | null;
  latitude: number;
  longitude: number;
  mapsUrl?: string | null;
  source: "partner_store" | "recent_venue";
  isStoreBranch?: boolean;
};

export type VerificationDocumentDto = {
  title: string;
  url: string;
  fileType?: string;
};

export type CommunityCalendarMemberDto = {
  id: string;
  userId: string;
  name: string;
  username?: string | null;
  image: string | null;
  role: "owner" | "admin" | "checkin_staff" | "member";
  createdAt: string;
};

export type CommunityCalendarDto = {
  id: string;
  slug: string;
  name: string;
  type: "community" | "author" | "publisher";
  description: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  city: string | null;
  contactEmail: string | null;
  socialLinks: {
    instagram?: string;
    twitter?: string;
    website?: string;
    discord?: string;
    telegram?: string;
    whatsapp?: string;
  } | null;
  verificationStatus: "pending" | "verified" | "rejected";
  rejectionReason?: string | null;
  verificationDocuments?: VerificationDocumentDto[] | null;
  followerCount: number;
  isFollowing?: boolean;
  isManager?: boolean;
  isMember?: boolean;
  memberRole?: "owner" | "admin" | "checkin_staff" | "member" | null;
  createdAt: string;
};

export type FeaturedWorkDto = {
  mediaType: "book" | "film" | "article" | "other";
  title: string;
  creator?: string;
  externalUrl?: string;
};

export type EventCoHostDto = {
  userId?: string;
  name: string;
  avatarUrl?: string;
  roleLabel?: string;
};

export type CollaboratorEntityKind =
  "user" | "author" | "community" | "publisher";

export type EventCollaboratorSuggestionDto = {
  key: string;
  kind: CollaboratorEntityKind;
  userId?: string;
  name: string;
  handle: string | null;
  subtitle: string | null;
  avatarUrl: string | null;
};

export type EventAttendeePreviewDto = {
  userId: string;
  name: string;
  image: string | null;
};

export type CommunityEventSummaryDto = {
  id: string;
  slug: string;
  calendarId: string;
  calendarSlug: string;
  calendarName: string;
  calendarAvatarUrl: string | null;
  bookId: string | null;
  bookSummary?: BookSummaryDto | null;
  featuredWork: FeaturedWorkDto | null;
  title: string;
  description: string;
  coverUrl: string;
  themePreset: EventTheme;
  visibility: "public" | "private_link";
  eventType: string;
  categoryTag: string;
  coHosts: EventCoHostDto[];
  format: "offline" | "online" | "hybrid";
  district: string | null;
  city: string | null;
  venueName: string | null;
  venueAddress: string | null;
  hideAddressUntilApproved: boolean;
  isAddressHidden: boolean;
  latitude: number | null;
  longitude: number | null;
  meetingPlatform?: MeetingPlatform | null;
  startsAt: string;
  endsAt: string;
  timezone: string;
  capacity: number | null;
  requiresApproval: boolean;
  allowWaitlist: boolean;
  registrationQuestions?: EventRegistrationQuestionDto[];
  status: "draft" | "pending_review" | "published" | "canceled" | "completed";
  attendeeCount: number;
  attendeesPreview: EventAttendeePreviewDto[];
  userRsvpStatus?:
    | "going"
    | "pending_approval"
    | "waitlisted"
    | "canceled"
    | "rejected"
    | null;
  canManage?: boolean;
  pendingRsvpCount?: number;
};

export type EventRegistrationQuestionType =
  | "short_text"
  | "long_text"
  | "phone"
  | "url"
  | "select"
  | "multi_select"
  | "checkbox";

export type EventRegistrationQuestionDto = {
  id: string;
  type: EventRegistrationQuestionType;
  label: string;
  placeholder?: string;
  required: boolean;
  options?: string[];
};

export type EventRegistrationAnswerDto = {
  questionId: string;
  label: string;
  type: EventRegistrationQuestionType;
  value: string | string[] | boolean;
};

export type CommunityEventDetailDto = CommunityEventSummaryDto & {
  logisticsNotes: string | null;
  onlineMeetingUrl: string | null;
  canManage: boolean;
  userRsvp?: EventRsvpDto | null;
};

export type EventRsvpDto = {
  id: string;
  eventId: string;
  userId: string;
  userName: string;
  userEmail: string;
  userImage: string | null;
  status: "going" | "pending_approval" | "waitlisted" | "canceled" | "rejected";
  checkinCode: string;
  checkedInAt: string | null;
  registrationAnswers?: EventRegistrationAnswerDto[];
  createdAt: string;
};

export type HostEventAnalyticsDto = {
  totalRsvps: number;
  goingCount: number;
  pendingCount: number;
  waitlistCount: number;
  checkedInCount: number;
};

// ---------------- Social Profile & Directory DTOs ---------------- //

export type SocialLinks = {
  instagram?: string;
  twitter?: string;
  website?: string;
  goodreads?: string;
  linkedin?: string;
  headerImage?: string;
};

export type ManagedCommunitySummaryDto = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  city: string | null;
  verificationStatus: "pending" | "verified" | "rejected";
  rejectionReason?: string | null;
  role: "owner" | "admin" | "checkin_staff" | "member";
  followerCount?: number;
  isFollowing?: boolean;
};

export type ManagedPublisherSummaryDto = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  logoUrl: string | null;
  headerImageUrl: string | null;
  city: string | null;
  topics?: string[];
  verificationStatus: PublisherVerificationStatus;
  rejectionReason?: string | null;
  role?: PublisherMemberRole | null;
  followerCount?: number;
  isFollowing?: boolean;
};

export type PublicProfileReviewDto = {
  id: string;
  rating: number;
  content: string;
  createdAt: string;
  book: BookSummaryDto;
};

export type ArticleHighlightAnchorDto = {
  startOffset: number;
  endOffset: number;
  prefix: string;
  suffix: string;
};

export type ArticleHighlightDto = {
  id: string;
  userId: string;
  postId: string;
  selectedText: string;
  color: HighlightColor;
  note: string | null;
  anchor?: ArticleHighlightAnchorDto | null;
  postCaption: string | null;
  postConfig: QuotePostConfig | null;
  isPosted: boolean;
  postedAt: string | null;
  createdAt: string;
};

export type SocialProfileDto = {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
  headerImage: string | null;
  bio: string;
  locationCity: string | null;
  socialLinks: SocialLinks | null;
  authorStatus: AuthorStatus;
  followersCount: number;
  followingCount: number;
  isFollowing?: boolean;
  isSubscribedUpdates?: boolean;
  isApprovedWriter?: boolean;
  canAccessAuthorStudio?: boolean;
  booksPublishedCount?: number;
  totalReadingMinutes?: number;
  isPublisher?: boolean;
  publisherSlug?: string | null;
  publisherName?: string | null;
  isCommunityOwner?: boolean;
  ownedCommunitySlug?: string | null;
  ownedCommunityName?: string | null;
  managedCommunities?: ManagedCommunitySummaryDto[];
  managedPublishers?: ManagedPublisherSummaryDto[];
  publishedBooks?: BookSummaryDto[];
  /** Books this person is reading or has finished. Always the profile owner's, never the viewer's. */
  publicShelves?: ShelfItemDto[];
  publicReviews?: PublicProfileReviewDto[];
  publicActivities?: ExplorePostItemDto[];
  publicNotes?: CreatorPostDto[];
  booksCompletedCount?: number;
  createdAt: string;
};

export type SocialRelationItemDto = {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
  bio: string | null;
  role?: string;
  type: "user" | "author" | "publisher" | "community";
  href: string;
  isFollowing: boolean;
};

export type AuthorDirectoryItemDto = {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
  bio: string;
  locationCity: string | null;
  authorStatus: AuthorStatus;
  bookCount: number;
  followerCount: number;
  isFollowing?: boolean;
};

export type ReaderDirectoryItemDto = {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
  bio: string;
  locationCity: string | null;
  booksReadCount: number;
  streakDays: number;
  followerCount: number;
  isFollowing?: boolean;
};

export type ExploreUserItemDto = {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
  bio: string | null;
  locationCity: string | null;
  authorStatus: AuthorStatus;
  followerCount?: number;
  bookCount?: number;
  booksReadCount?: number;
  streakDays?: number;
  isFollowing?: boolean;
};

export type ExplorePostItemDto = {
  id: string;
  type: "quote" | "review" | "session";
  content: string;
  note?: string | null;
  createdAt: string;
  author: {
    id: string;
    name: string;
    username: string | null;
    image: string | null;
  };
  book: {
    id: string;
    slug: string;
    title: string;
    author: string;
    coverColor?: string | null;
    coverUrl?: string | null;
    publishedYear?: number | null;
    genres?: string[];
    pageCount?: number | null;
  };
  rating?: number;
  color?: HighlightColor;
  chapterNumber?: number | null;
  pageNumber?: number | null;
  pagesRead?: number;
  durationSeconds?: number;
  avgWpm?: number | null;
  wordsRead?: number | null;
  title?: string | null;
  startProgressPercent?: number | null;
  endProgressPercent?: number | null;
  startChapterNumber?: number | null;
  endChapterNumber?: number | null;
  highlightsCount?: number;
  postCaption?: string | null;
  postConfig?: QuotePostConfig | SessionPostConfig | null;
  likeCount?: number;
  commentCount?: number;
  likedByMe?: boolean;
};

export type TrendingTopicDto = {
  slug: string;
  label: string;
  kind: "topic" | "category";
  postCount: number;
  bookCount: number;
  thumbnailUrl: string | null;
};

export type UnifiedExploreResultDto = {
  users: ExploreUserItemDto[];
  books: BookSummaryDto[];
  posts: ExplorePostItemDto[];
  communities: ManagedCommunitySummaryDto[];
  publishers: ManagedPublisherSummaryDto[];
  creatorPosts?: CreatorPostDto[];
  articles?: CreatorPostDto[];
  topics?: TrendingTopicDto[];
};

// ---------------- Publisher & B2B2C DTOs ---------------- //

export type PublisherVerificationStatus = "pending" | "verified" | "rejected";
export type PublisherMemberRole = "owner" | "editor" | "finance";

export type PublisherApprovedWriterStatus = "invited" | "active" | "revoked";

export type PublisherApprovedWriterSummaryDto = {
  id: string;
  userId: string | null;
  name: string;
  username: string | null;
  image: string | null;
};

export type PublisherApprovedWriterDto = {
  id: string;
  publisherId: string;
  userId: string | null;
  invitedEmail: string | null;
  status: PublisherApprovedWriterStatus;
  canFastTrack: boolean;
  name: string | null;
  username: string | null;
  image: string | null;
  acceptedAt: string | null;
  createdAt: string;
};

export type StoreBranchDto = {
  id: string;
  chainName: PartnerType;
  branchName: string;
  city: string;
  address: string;
};

export type PublisherBookInventoryItemDto = {
  branchId: string;
  branchName: string;
  chainName: PartnerType;
  city: string;
  address: string;
  rakyatStock: number;
  standardStock: number;
  stockStatus: string;
  lastSyncedAt: string;
};

export type UploadedMediaDto = {
  key: string;
  url: string;
  contentType: string;
  bytes: number;
};

export type PublisherRegistrationType =
  "isbn_prefix" | "association_member" | "business_entity" | "indie_imprint";

export type PublisherDto = {
  id: string;
  slug: string;
  name: string;
  countryCode: string;
  registrationType: PublisherRegistrationType | null;
  registrationNumber: string | null;
  ikapiNumber: string | null;
  description: string | null;
  logoUrl: string | null;
  headerImageUrl?: string | null;
  city: string | null;
  address: string | null;
  contactEmail: string | null;
  topics?: string[];
  isAcceptingSubmissions?: boolean;
  submissionGuidelines?: string | null;
  topicMatchScore?: number;
  matchedTopics?: string[];
  approvedWriters?: PublisherApprovedWriterSummaryDto[];
  isCurrentUserApprovedWriter?: boolean;
  verificationStatus: PublisherVerificationStatus;
  rejectionReason?: string | null;
  verificationDocuments?: VerificationDocumentDto[] | null;
  socialLinks?: {
    instagram?: string;
    twitter?: string;
    website?: string;
    whatsapp?: string;
  } | null;
  verifiedAt: string | null;
  freeClaimCodeQuotaPerBook: number;
  claimCodeFeeIdr: number;
  totalBooks?: number;
  followerCount?: number;
  isFollowing?: boolean;
  currentUserRole?: PublisherMemberRole | null;
  createdAt: string;
  updatedAt: string;
};

export type PublisherMemberDto = {
  id: string;
  publisherId: string;
  userId: string;
  role: PublisherMemberRole;
  name: string;
  username: string | null;
  email?: string;
  image: string | null;
  createdAt: string;
};

export type ManuscriptSubmissionStatus =
  | "draft"
  | "pending_review"
  | "in_editing"
  | "revision_requested"
  | "published"
  | "rejected";

export type ManuscriptChapterDto = {
  id: string;
  manuscriptId: string;
  chapterNumber: number;
  titleId: string;
  contentId: string;
  contentEn: string | null;
  blueprintContent: string | null;
  estimatedMinutes: number;
  createdAt: string;
  updatedAt: string;
};

export type ManuscriptSubmissionDto = {
  id: string;
  authorUserId: string;
  authorName?: string;
  publisherId: string | null;
  publisherName?: string | null;
  title: string;
  slug?: string | null;
  coverUrl?: string | null;
  coverColor?: string | null;
  category?: string | null;
  synopsis: string;
  sourceLanguage?: ManuscriptSourceLanguage;
  targetAudience?: ManuscriptTargetAudience;
  authorNotes?: string | null;
  isbn?: string | null;
  estimatedPages?: number | null;
  editorialNotes?: string | null;
  proposedDigitalPolicy: BookDistributionModel;
  proposedDigitalPriceIdr: number | null;
  printSimJson: Record<string, unknown> | null;
  status: ManuscriptSubmissionStatus;
  rejectionReason: string | null;
  publishedBookId: string | null;
  isCatalogRevision?: boolean;
  isApprovedWriter?: boolean;
  chapters?: ManuscriptChapterDto[];
  totalChapters?: number;
  createdAt: string;
  updatedAt: string;
};

export type PublisherCatalogBookDto = BookSummaryDto & {
  activeRevisionManuscriptId: string | null;
  activeRevisionUpdatedAt: string | null;
  paidPurchaseCount: number;
};

export type BookClaimBatchDto = {
  id: string;
  bookId: string;
  bookSlug?: string;
  bookTitle?: string;
  publisherId: string;
  publisherName?: string;
  batchName: string;
  totalCodes: number;
  unitFeeIdr: number;
  billingStatus: "free_tier" | "unbilled" | "paid";
  createdAt: string;
};

export type PublishManuscriptResultDto = {
  publishedBookId: string;
  book: BookSummaryDto;
  claimBatch: BookClaimBatchDto | null;
};

export type BookPurchaseDto = {
  id: string;
  userId: string | null;
  bookId: string;
  bookSlug?: string;
  bookTitle?: string;
  bookCoverUrl?: string;
  priceIdr: number;
  tax?: {
    subtotalIdr: number;
    taxIdr: number;
    rateBps: number;
  } | null;
  publisherShareIdr: number;
  authorShareIdr?: number;
  affiliateCalendarId: string | null;
  affiliateCommissionIdr: number;
  anzabookNetIdr: number;
  status: "pending" | "paid" | "failed" | "canceled" | "expired" | "refunded";
  paymentMethod: string;
  checkoutUrl?: string | null;
  createdAt: string;
  paidAt?: string | null;
};

export type BookPurchaseOrderDto = {
  id: string;
  bookId: string;
  bookSlug: string;
  bookTitle: string;
  bookCoverUrl: string;
  priceIdr: number;
  tax: {
    subtotalIdr: number;
    taxIdr: number;
    rateBps: number;
  } | null;
  status: "pending" | "paid" | "failed" | "canceled" | "expired" | "refunded";
  checkoutUrl: string | null;
  createdAt: string;
  paidAt: string | null;
};

export type CommunityWalletLedgerDto = {
  id: string;
  calendarId: string;
  entryType:
    | "affiliate_nakama"
    | "affiliate_book_purchase"
    | "paid_event_ticket"
    | "payout_withdrawal";
  amountIdr: number;
  sourceOrderId: string | null;
  sourceEventId: string | null;
  sourceBookPurchaseId: string | null;
  description: string;
  createdAt: string;
};

export type CommunityWalletDto = {
  calendarId: string;
  calendarName: string;
  balanceIdr: number;
  totalAffiliateNakamaIdr: number;
  totalAffiliateBookPurchasesIdr: number;
  totalPaidEventTicketsIdr: number;
  totalPayoutsWithdrawnIdr: number;
  recentLedgers: CommunityWalletLedgerDto[];
};

export type AdminOverviewDto = {
  pendingCalendarsCount: number;
  pendingAuthorsCount: number;
  pendingPublishersCount: number;
  pendingSpotsCount?: number;
  openSpotReportsCount?: number;
  pendingEventsCount?: number;
  openEventReportsCount?: number;
  openContentReportsCount?: number;
  pendingDrmAppealsCount?: number;
  highRiskDrmEvents24hCount: number;
  estimatedNakamaRoyaltyPoolIdr: number;
  totalSinglePurchaseSalesIdr: number;
  totalPublisherShareIdr: number;
  totalAffiliateCommissionsIdr: number;
  totalNetAnzabookIdr: number;
};

export type DrmSecurityEventType =
  | "screenshot_shortcut"
  | "clipboard_copy"
  | "devtools_attempt"
  | "dom_tampering"
  | "print_save_attempt"
  | "api_scrape_anomaly"
  | "context_menu"
  | "drag_attempt"
  | "window_blur"
  | "visibility_hidden"
  | "multi_touch";

export type DrmSecurityRiskLevel = "high" | "medium" | "low";

export type DrmSecurityEventDto = {
  id: string;
  userId: string;
  userName: string;
  username: string | null;
  userEmail: string;
  userAvatarUrl?: string | null;
  watermarkCode: string;
  bookId: string | null;
  bookSlug: string;
  bookTitle: string | null;
  bookCoverUrl?: string | null;
  chapterNumber: number | null;
  eventType: DrmSecurityEventType;
  riskLevel: DrmSecurityRiskLevel;
  triggerDetail: string;
  clientOs: string;
  createdAt: string;
};

export type AdminDrmEventsSummaryDto = {
  totalEvents: number;
  highRiskCount: number;
  mediumRiskCount: number;
  lowRiskCount: number;
  last24hHighRiskCount: number;
  uniqueFlaggedUsersCount: number;
};

export type AdminDrmEventsListResponse =
  AdminPaginatedResponse<DrmSecurityEventDto> & {
    summary: AdminDrmEventsSummaryDto;
  };

export type DrmWatermarkTraceDto = {
  watermarkCode: string;
  userId: string;
  userName: string;
  username: string | null;
  userEmail: string;
  userAvatarUrl?: string | null;
  bookId: string;
  bookSlug: string;
  bookTitle: string;
  bookCoverUrl?: string | null;
  activeSuspensionStatus?: DrmSuspensionStatus | null;
  createdAt: string;
  lastSeenAt: string;
  recentEvents: DrmSecurityEventDto[];
};

export type DrmSuspensionStatus =
  "suspended" | "appeal_pending" | "reinstated" | "rejected";

export type DrmSuspensionSource = "auto" | "manual";

export type DrmReaderSuspensionDto = {
  id: string;
  userId: string;
  userName: string;
  username: string | null;
  userEmail: string;
  userAvatarUrl?: string | null;
  status: DrmSuspensionStatus;
  suspensionSource?: DrmSuspensionSource;
  freezeReason?: string | null;
  cycleNumber: number;
  triggerCount: number;
  lastEventType: DrmSecurityEventType;
  lastBookSlug: string | null;
  suspendedAt: string;
  appealMessage: string | null;
  appealedAt: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  reinstatedAt: string | null;
};

export type ReaderDrmStatusDto = {
  status: "active" | DrmSuspensionStatus;
  highRiskCount: number;
  strikeLimit: number;
  latestSuspension: DrmReaderSuspensionDto | null;
};

export type RecordDrmEventResultDto = {
  id: string;
  riskLevel: DrmSecurityRiskLevel;
  createdAt: string;
  highRiskCount: number;
  strikeLimit: number;
  suspensionTriggered: boolean;
  readerStatus: "active" | DrmSuspensionStatus;
};

export type AdminDrmSuspensionsListResponse =
  AdminPaginatedResponse<DrmReaderSuspensionDto> & {
    summary: {
      activeSuspendedCount: number;
      appealPendingCount: number;
      reinstatedCount: number;
      rejectedCount: number;
    };
  };

export type AdminCalendarDto = {
  id: string;
  slug: string;
  name: string;
  type: string;
  description: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  city: string | null;
  contactEmail: string | null;
  socialLinks: Record<string, string> | null;
  verificationStatus: "pending" | "verified" | "rejected";
  rejectionReason?: string | null;
  verificationDocuments?: VerificationDocumentDto[] | null;
  createdByUserId: string;
  creatorName: string | null;
  creatorEmail: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminAuthorApplicationDto = {
  id: string;
  userId: string;
  displayName: string;
  bio: string | null;
  portfolioUrl: string | null;
  avatarUrl?: string | null;
  locationCity?: string | null;
  socialLinks?: Record<string, string | undefined> | null;
  claimedBookId: string | null;
  claimedBookTitle: string | null;
  claimedBookCover: string | null;
  claimedBookSlug?: string | null;
  status: "pending" | "verified" | "rejected";
  rejectionReason?: string | null;
  verificationDocuments?: VerificationDocumentDto[] | null;
  reviewedByUserId: string | null;
  reviewerName?: string | null;
  reviewNotes: string | null;
  userName: string | null;
  userEmail: string | null;
  userUsername?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminPublishManuscriptResultDto = {
  publishedBookId: string;
  book: Record<string, unknown>;
  claimBatch: BookClaimBatchDto | null;
};

export type AdminCreateClaimBatchResultDto = {
  batch: BookClaimBatchDto;
  codes: string[];
};

export type AdminClaimBatchCodesDto = {
  batch: BookClaimBatchDto;
  codes: {
    id: string;
    code: string;
    isDemo: boolean;
    claimedByUserId: string | null;
    claimedAt: string | null;
    createdAt: string;
  }[];
};

// ---------------- Reading Spots DTOs ---------------- //

export type {
  SpotCategory,
  SpotNoiseLevel,
  SpotPriceRange,
  SpotReportReason,
  SpotReviewTag,
  SpotSource,
  SpotStatus,
  SpotVerifiedBadge,
} from "../validators/spots";

export type SpotFacilitiesDto = {
  wifi?: boolean;
  powerOutlets?: boolean;
  airConditioned?: boolean;
  quietZone?: boolean;
  hasBookCollection?: boolean;
  outdoorSeating?: boolean;
  prayerRoom?: boolean;
  parking?: boolean;
};

export type ReadingSpotSummaryDto = {
  id: string;
  slug: string;
  name: string;
  category: SpotCategory;
  description: string | null;
  address: string;
  district: string | null;
  city: string;
  province: string | null;
  countryCode: string;
  country: string;
  latitude: number;
  longitude: number;
  googleMapsUrl: string | null;
  googlePlaceId: string | null;
  instagramHandle: string | null;
  websiteUrl: string | null;
  openingHoursText: string | null;
  priceRange: SpotPriceRange;
  noiseLevel: SpotNoiseLevel;
  facilities: SpotFacilitiesDto;
  coverUrl: string | null;
  verifiedBadge: SpotVerifiedBadge;
  linkedBranchId: string | null;
  linkedCalendarId: string | null;
  ratingAvg: number;
  ratingCount: number;
  bookmarkCount: number;
  distanceMeters?: number | null;
  isBookmarked?: boolean;
};

export type ReadingSpotUpcomingEventDto = {
  id: string;
  slug: string;
  title: string;
  startAt: string;
};

export type ReadingSpotReviewDto = {
  id: string;
  spotId: string;
  userId: string;
  userName: string;
  userUsername: string | null;
  userImage: string | null;
  rating: number;
  content: string;
  tags: SpotReviewTag[];
  helpfulCount: number;
  createdAt: string;
  updatedAt: string;
};

export type ReadingSpotDetailDto = ReadingSpotSummaryDto & {
  linkedBranchName?: string | null;
  linkedCalendarSlug?: string | null;
  linkedCalendarName?: string | null;
  upcomingEvents?: ReadingSpotUpcomingEventDto[];
  myReview?: ReadingSpotReviewDto | null;
  status?: SpotStatus;
  source?: SpotSource;
  rejectionReason?: string | null;
};

export type ReadingSpotMapPinDto = {
  id: string;
  slug: string;
  name: string;
  category: SpotCategory;
  city: string;
  countryCode: string;
  latitude: number;
  longitude: number;
  verifiedBadge: SpotVerifiedBadge;
  linkedBranchId: string | null;
  ratingAvg: number;
  ratingCount: number;
  distanceMeters?: number | null;
};

export type ListSpotPinsResponseDto = {
  data: ReadingSpotMapPinDto[];
  meta: {
    total: number;
    limit?: number;
    offset?: number;
  };
};

export type AuthCapabilitiesDto = {
  googleEnabled: boolean;
  passwordEnabled: boolean;
  emailOtpEnabled: boolean;
};

export type ListSpotsResponseDto = {
  data: ReadingSpotSummaryDto[];
  meta: {
    total: number;
    limit?: number;
    offset?: number;
  };
};

export type SpotCitySummaryDto = {
  city: string;
  province: string | null;
  countryCode: string;
  country: string;
  count: number;
  latitude: number;
  longitude: number;
};

export type SpotCountrySummaryDto = {
  countryCode: string;
  country: string;
  count: number;
  latitude: number;
  longitude: number;
};

export type SpotPlaceSearchResultDto = {
  city: string;
  province: string | null;
  countryCode: string;
  country: string;
  latitude: number;
  longitude: number;
  bbox?: readonly [number, number, number, number] | null;
  spotCount: number;
  source: "database" | "osm";
};

export type SpotViewerRegionDto = {
  countryCode: string;
  country: string;
  city: string | null;
  latitude: number;
  longitude: number;
  bbox: readonly [number, number, number, number];
  source: "edge_ip" | "default";
};

export type SpotNearbyMatchDto = {
  id: string;
  slug: string;
  name: string;
  category: SpotCategory;
  address: string;
  city: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  status: SpotStatus;
};

export type SpotGeocodeResultDto = {
  displayName: string;
  address: string;
  district: string | null;
  city: string;
  province: string | null;
  countryCode: string;
  country: string;
  latitude: number;
  longitude: number;
};

export type ReadingSpotReportDto = {
  id: string;
  spotId: string;
  reviewId: string | null;
  reporterUserId: string;
  reporterName: string | null;
  reasonType: SpotReportReason;
  details: string;
  status: "open" | "resolved" | "dismissed";
  resolvedByUserId?: string | null;
  resolvedByName?: string | null;
  resolutionNote?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
};

export type AdminSpotModerationItemDto = ReadingSpotDetailDto & {
  submittedByUserId: string | null;
  submitterName: string | null;
  submitterEmail: string | null;
  submitterAvatarUrl?: string | null;
  reviewsCount?: number;
  openReportsCount: number;
  recentReports: ReadingSpotReportDto[];
  createdAt: string;
  updatedAt: string;
};

export type AdminSpotsSummaryDto = {
  pendingCount: number;
  openReportsCount: number;
  publishedCount: number;
  rejectedCount: number;
  closedCount: number;
  categoryBreakdown: Array<{ category: SpotCategory; count: number }>;
  countryBreakdown: Array<{ countryCode: string; count: number }>;
};

export type AdminSpotsListResponse =
  AdminPaginatedResponse<AdminSpotModerationItemDto> & {
    summary: AdminSpotsSummaryDto;
  };

export type AdminSpotReviewModerationRowDto = {
  id: string;
  spotId: string;
  userId: string;
  userName: string;
  userUsername: string | null;
  userEmail: string;
  userAvatarUrl: string | null;
  rating: number;
  content: string;
  tags: SpotReviewTag[];
  helpfulCount: number;
  openReportsCount: number;
  createdAt: string;
};

export type CreatorPostType = "note" | "article";
export type CreatorPostStatus = "draft" | "published" | "unpublished";
export type CreatorPostAccessTier = "free" | "paid";
export type AnalyticsEntityType = "user" | "author" | "publisher" | "community";

export type CreatorPostAuthorDto = {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
  authorStatus: AuthorStatus;
};

export type CreatorPostQuotedBookDto = {
  id: string;
  slug: string;
  title: string;
  author: string;
  coverUrl: string | null;
  coverColor: string;
};

export type CreatorPostSpotDto = {
  id: string;
  slug: string;
  name: string;
  city: string;
};

export type CreatorPostDto = {
  id: string;
  authorUserId: string;
  postType: CreatorPostType;
  status: CreatorPostStatus;
  accessTier: CreatorPostAccessTier;
  isPaywalled?: boolean;
  title: string | null;
  excerpt: string | null;
  coverUrl: string | null;
  mediaUrls: string[];
  bodyText: string;
  bodyJson: Record<string, unknown> | null;
  topicTag: string | null;
  quoteText: string | null;
  quotedBookId: string | null;
  quotedBook: CreatorPostQuotedBookDto | null;
  spotId: string | null;
  spot: CreatorPostSpotDto | null;
  hasSpoiler: boolean;
  wordCount: number;
  version: number;
  readingTimeMinutes?: number;
  previewTruncated?: boolean;
  likeCount: number;
  likedByMe?: boolean;
  bookmarkCount: number;
  bookmarkedByMe?: boolean;
  commentCount: number;
  repostCount: number;
  viewCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: CreatorPostAuthorDto;
};

export type StudioPostsStatusCountsDto = {
  published: number;
  draft: number;
  unpublished: number;
};

export type MyCreatorPostsResponseDto = {
  items: CreatorPostDto[];
  counts: StudioPostsStatusCountsDto;
  hasMore: boolean;
  nextOffset: number | null;
};

export type CreatorBookmarkToggleDto = {
  bookmarked: boolean;
  bookmarkCount: number;
};

export type CreatorBookmarksResponseDto = {
  items: CreatorPostDto[];
  hasMore: boolean;
  nextOffset: number | null;
};

export type CreatorPostReplyDto = {
  id: string;
  postId: string;
  parentReplyId: string | null;
  bodyText: string;
  likeCount: number;
  likedByMe: boolean;
  createdAt: string;
  author: CreatorPostAuthorDto;
  children: CreatorPostReplyDto[];
};

export type CreatorPostAuthorSidebarDto = {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
  bio: string | null;
  authorStatus: AuthorStatus;
  followersCount: number;
  isFollowing: boolean;
};

export type DiscussionTargetType = "note" | "article" | "quote" | "session";

export type CreatorPostDetailDto = {
  post: CreatorPostDto;
  likedByMe: boolean;
  authorProfile: CreatorPostAuthorSidebarDto;
  replies: CreatorPostReplyDto[];
  watermark?: string;
};

export type DiscussionDetailDto = {
  targetType: DiscussionTargetType;
  targetId: string;
  creatorPost: CreatorPostDto | null;
  socialPost: ExplorePostItemDto | null;
  likeCount: number;
  commentCount: number;
  repostCount: number;
  viewCount?: number;
  likedByMe: boolean;
  authorProfile: CreatorPostAuthorSidebarDto;
  replies: CreatorPostReplyDto[];
  hasMoreReplies?: boolean;
  totalTopLevelReplies?: number;
  watermark?: string;
};

export type HomeFeedItemDto =
  | {
      kind: "quote";
      id: string;
      publishedAt: string;
      post: ExplorePostItemDto;
      likeCount?: number;
      commentCount?: number;
      likedByMe?: boolean;
    }
  | {
      kind: "session";
      id: string;
      publishedAt: string;
      post: ExplorePostItemDto;
      likeCount?: number;
      commentCount?: number;
      likedByMe?: boolean;
    }
  | {
      kind: "note";
      id: string;
      publishedAt: string;
      creatorPost: CreatorPostDto;
      likedByMe?: boolean;
    }
  | {
      kind: "article";
      id: string;
      publishedAt: string;
      creatorPost: CreatorPostDto;
      likedByMe?: boolean;
    };

export type HomeFeedMode = "for_you" | "following" | "topic";

export type FeedRuleAction = "boost" | "mute";

export type PinnedTimelineDto = {
  id: string;
  topicSlug: string;
  topicLabel: string;
  iconKey: string | null;
  position: number;
  createdAt: string;
};

export type FeedRuleDto = {
  id: string;
  action: FeedRuleAction;
  topicText: string;
  durationDays: 7 | 30 | null;
  expiresAt: string | null;
  createdAt: string;
};

export type FeedPreferencesDto = {
  pinnedTimelines: PinnedTimelineDto[];
  rules: FeedRuleDto[];
};

export type FeedTopicOptionDto = {
  slug: string;
  label: string;
  iconKey: string;
  postCount: number;
  bookCount: number;
  source: "curated" | "live";
};

export type FeedTopicsDirectoryDto = {
  curatedTopics: FeedTopicOptionDto[];
  liveTopics: FeedTopicOptionDto[];
};

export type HomeFeedResponseDto = {
  items: HomeFeedItemDto[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  nextCursor?: string | null;
  mode?: HomeFeedMode;
  activeTopic?: string | null;
  asOf?: string;
  requiresAuth?: boolean;
};

export type BlockedUserItemDto = {
  userId: string;
  name: string;
  username: string | null;
  image: string | null;
  blockedAt: string;
};

export type MutedUserItemDto = {
  userId: string;
  name: string;
  username: string | null;
  image: string | null;
  mutedAt: string;
};

export type HomeRecommendationItemDto = {
  entityType: "user" | "publisher" | "community";
  id: string;
  name: string;
  handleOrSlug: string;
  subtitle: string;
  avatarUrl: string | null;
  isVerified: boolean;
  isFollowing: boolean;
  followerCount?: number;
};

export type HomeRecommendationsDto = {
  users: HomeRecommendationItemDto[];
  publishers: HomeRecommendationItemDto[];
  communities: HomeRecommendationItemDto[];
};

export type FollowingActivityKind =
  "note" | "article" | "quote" | "session" | "book" | "event";

export type FollowingActivityItemDto = {
  entityType: EntityKind;
  id: string;
  name: string;
  handleOrSlug: string;
  avatarUrl: string | null;
  isVerified: boolean;
  latestActivityAt: string | null;
  latestActivityKind: FollowingActivityKind | null;
  lastSeenAt: string | null;
  hasUnreadUpdate: boolean;
  followerCount: number;
  isFollowing: true;
};

export type SearchSuggestResponseDto = {
  topics: TrendingTopicDto[];
  people: ExploreUserItemDto[];
  publishers: ManagedPublisherSummaryDto[];
  communities: ManagedCommunitySummaryDto[];
  books: BookSummaryDto[];
};

export type CategoryShelfDto = {
  name: string;
  slug: string;
  bookCount: number;
  previewBooks: BookSummaryDto[];
};

export type ExploreSpotlightDto = {
  kind: "book" | "note" | "article" | "event";
  id: string;
  title: string;
  subtitle: string;
  href: string;
  coverBook?: BookSummaryDto | null;
  imageUrl?: string | null;
  badgeLabel: string;
};

export type ExploreOverviewDto = {
  spotlight: ExploreSpotlightDto | null;
  trendingTopics: TrendingTopicDto[];
  categoryShelves: CategoryShelfDto[];
  featuredNotes: CreatorPostDto[];
  featuredSocialPosts: ExplorePostItemDto[];
  featuredArticles: CreatorPostDto[];
  upcomingEvents: CommunityEventSummaryDto[];
  topBooks: BookSummaryDto[];
  topCreators: HomeRecommendationItemDto[];
};

export type StudioAnalyticsDailyPointDto = {
  date: string;
  views: number;
  validReadMinutes: number;
  readingMinutes?: number;
  followersDelta: number;
  rsvps: number;
  checkins: number;
  revenueNetIdr: number;
};

export type StudioAnalyticsTopBookDto = {
  id: string;
  slug: string;
  title: string;
  coverUrl: string;
  coverColor: string;
  digitalPolicy: BookDistributionModel;
  readCount: number;
  ratingAvg: number;
  ratingCount: number;
  sessionMinutesInPeriod: number;
  royaltyMinutesInPeriod: number;
  uniqueReadersInPeriod: number;
};

export type StudioAnalyticsTopArticleDto = {
  id: string;
  title: string;
  coverUrl: string | null;
  publishedAt: string | null;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  bookmarkCount: number;
  wordCount: number;
};

export type StudioAnalyticsTopNoteDto = {
  id: string;
  excerpt: string;
  publishedAt: string | null;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  bookmarkCount: number;
};

export type StudioAnalyticsBreakdownDto = {
  booksCount: number;
  articlesCount: number;
  notesCount: number;
  totalBookReads: number;
  totalReadingSessionsInPeriod: number;
  totalReadingMinutesInPeriod: number;
  royaltyValidMinutesInPeriod: number;
  totalUniqueReadersInPeriod: number;
  articleViews: number;
  noteViews: number;
  articleLikes: number;
  articleComments: number;
  articleBookmarks: number;
  bookRatingsAvg: number;
  bookRatingsCount: number;
  royaltyRevenueInPeriodIdr: number;
};

export type StudioAnalyticsSummaryDto = {
  entityType: AnalyticsEntityType;
  entityId: string;
  entityName: string;
  days: number;
  totals: {
    views: number;
    followers: number;
    publishedPosts: number;
    publishedBooks: number;
    validReadMinutes: number;
    uniqueReaders: number;
    rsvps: number;
    checkins: number;
    revenueNetIdr: number;
  };
  series: StudioAnalyticsDailyPointDto[];
  breakdown?: StudioAnalyticsBreakdownDto;
  topBooks?: StudioAnalyticsTopBookDto[];
  topArticles?: StudioAnalyticsTopArticleDto[];
  topNotes?: StudioAnalyticsTopNoteDto[];
};

export type AdminPageMeta = {
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
};

export type AdminPaginatedResponse<T> = {
  data: T[];
  meta: AdminPageMeta;
};

export type AdminAuditLogDto = {
  id: string;
  actorUserId: string | null;
  actorName: string;
  actorEmail: string;
  actorImage?: string | null;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string | null;
  reason: string | null;
  metadataJson: Record<string, unknown> | null;
  reqId: string | null;
  ipAddress: string | null;
  createdAt: string;
};

export type AdminAuditActorOptionDto = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
};

export type AdminAuditDailyVolumePointDto = {
  date: string;
  total: number;
  users: number;
  partners: number;
  finance: number;
  moderation: number;
  system: number;
};

export type AdminAuditLogsResponseDto =
  AdminPaginatedResponse<AdminAuditLogDto> & {
    dailyVolume: AdminAuditDailyVolumePointDto[];
    availableActors?: AdminAuditActorOptionDto[];
  };

export type AdminStaffMemberDto = {
  id: string;
  name: string;
  email: string;
  username: string | null;
  image: string | null;
  role: string;
  roles: string[];
  emailVerified?: boolean;
  banned?: boolean;
  banExpires?: string | null;
  activeSessionsCount?: number;
  lastSessionAt?: string | null;
  updatedAt: string;
  createdAt: string;
};

export type AdminSlaQueueItemDto = {
  key: string;
  label: string;
  pendingCount: number;
  oldestCreatedAt: string | null;
  ageBuckets: {
    under24h: number;
    h24To72h: number;
    over72h: number;
  };
  targetPath: string;
  requiredPermission:
    "partners" | "spots" | "events" | "moderation" | "drm" | "finance";
};

export type AdminServiceHealthItemDto = {
  key:
    | "database"
    | "workers_runtime"
    | "storage"
    | "email"
    | "oauth"
    | "payment"
    | "bank_crypto"
    | "telemetry";
  label: string;
  status: "healthy" | "dev_fallback" | "unconfigured" | "degraded";
  detail: string;
};

export type AdminDashboardReadingPointDto = {
  date: string;
  newUsers: number;
  activeReaders: number;
  validSessions: number;
  prevActiveReaders: number;
};

export type AdminDashboardAppTrafficPointDto = {
  date: string;
  guestVisitors: number;
  signedInActive: number;
  guestConversions: number;
  prevTotalVisitors: number;
};

export type AdminDashboardAppTrafficSummaryDto = {
  totalAppVisitorsInPeriod: number;
  guestVisitorsInPeriod: number;
  newGuestVisitorsInPeriod: number;
  returningGuestVisitorsInPeriod: number;
  signedInActiveInPeriod: number;
  guestToAccountConversionsInPeriod: number;
  prevTotalAppVisitorsInPeriod: number;
  prevGuestVisitorsInPeriod: number;
  prevSignedInActiveInPeriod: number;
  lastPresenceAt: string | null;
};

export type AdminRetentionSummaryMetricDto = {
  ratePercent: number | null;
  retainedCount: number;
  eligibleCount: number;
  previousRatePercent: number | null;
};

export type AdminRetentionBucketDto = {
  offset: number;
  label: string;
  retainedCount: number | null;
  ratePercent: number | null;
};

export type AdminRetentionCohortRowDto = {
  cohortStartDate: string;
  cohortLabel: string;
  cohortSize: number;
  buckets: AdminRetentionBucketDto[];
};

export type AdminRetentionDto = {
  segment: "all" | "signed_in" | "guest";
  granularity: "weekly" | "daily";
  generatedAt: string;
  trackingStartedAt: string | null;
  summary: {
    d1: AdminRetentionSummaryMetricDto;
    d7: AdminRetentionSummaryMetricDto;
    d30: AdminRetentionSummaryMetricDto;
    guestConversion: {
      newGuestsCount: number;
      returningGuestsCount: number;
      convertedCount: number;
      conversionRatePercent: number | null;
      returningRatePercent: number | null;
    };
  };
  bucketLabels: string[];
  cohorts: AdminRetentionCohortRowDto[];
};

export type AdminDashboardRevenuePointDto = {
  date: string;
  nakamaNetIdr: number;
  creatorPoolIdr: number;
  singlePurchaseNetIdr: number;
  communityLedgerIdr: number;
};

export type AdminDashboardFunnelStepDto = {
  step:
    "registered" | "verified" | "started_reading" | "valid_read" | "converted";
  label: string;
  count: number;
  conversionPercent: number;
};

export type AdminDashboardCatalogBreakdownDto = {
  policy: "free_open" | "nakama_subscription" | "single_purchase";
  label: string;
  bookCount: number;
  validReadMinutes: number;
};

export type AdminDashboardDto = {
  period: "today" | "7d" | "30d" | "month" | "quarter";
  generatedAt: string;
  northStar: {
    totalUsers: number;
    newUsersInPeriod: number;
    activeReadersInPeriod: number;
    validFirstReadRatePercent: number;
    activeNakamaMembers: number;
    publishedBooksCount: number;
  };
  appTraffic: AdminDashboardAppTrafficSummaryDto;
  previousPeriod: {
    newUsersInPeriod: number;
    activeReadersInPeriod: number;
    validFirstReadRatePercent: number;
    netNakamaRevenueIdr: number | null;
    singlePurchaseNetRevenueIdr: number | null;
    paidOrdersCount: number | null;
  };
  finance: {
    netNakamaRevenueIdr: number;
    creatorPoolIdr: number;
    creatorPoolRatePercent: number;
    singlePurchaseNetRevenueIdr: number;
    unpaidCommunityLedgerIdr: number;
    paidOrdersCount: number;
  } | null;
  series: {
    readingGrowth: AdminDashboardReadingPointDto[];
    appTraffic: AdminDashboardAppTrafficPointDto[];
    revenue: AdminDashboardRevenuePointDto[] | null;
  };
  funnel: AdminDashboardFunnelStepDto[];
  catalogBreakdown: AdminDashboardCatalogBreakdownDto[];
  slaQueues: AdminSlaQueueItemDto[];
  recentAuditLogs: AdminAuditLogDto[];
  serviceHealth: AdminServiceHealthItemDto[];
};

export type AdminUserListItemDto = {
  id: string;
  name: string;
  email: string;
  username: string | null;
  image: string | null;
  emailVerified: boolean;
  role: string;
  authorStatus: AuthorStatus;
  isPartnerManager: boolean;
  nakamaExpiresAt: string | null;
  isNakamaActive: boolean;
  isDrmSuspended: boolean;
  banned: boolean;
  banReason: string | null;
  banExpires: string | null;
  createdAt: string;
};

export type AdminUsersAcquisitionPointDto = {
  date: string;
  verifiedSignups: number;
  unverifiedSignups: number;
  nakamaActivations: number;
};

export type AdminUsersSummaryDto = {
  range: "14d" | "30d";
  counts: {
    all: number;
    newLast30d: number;
    nakamaActive: number;
    nakamaExpiring7d: number;
    verifiedAuthor: number;
    partnerManager: number;
    drmSuspended: number;
    banned: number;
    emailUnverified: number;
  };
  acquisitionSeries: AdminUsersAcquisitionPointDto[];
};

export type AdminUserDossierDto = {
  access: {
    canViewOrders: boolean;
    canViewSessions: boolean;
    canViewDrm: boolean;
    canViewAudit: boolean;
  };
  profile: AdminUserListItemDto & {
    bio: string;
    locationCity: string | null;
    socialLinks: {
      instagram?: string;
      twitter?: string;
      website?: string;
      goodreads?: string;
      linkedin?: string;
      headerImage?: string;
    } | null;
    authProviders: string[];
    hasPasswordAccount: boolean;
    paidNakamaExpiresAt: string | null;
    complimentaryDaysBalance: number;
    hasActiveComplimentaryNakama: boolean;
    managedPublishers: Array<{
      id: string;
      name: string;
      slug: string;
      role: string;
    }>;
    managedCommunities: Array<{
      id: string;
      name: string;
      slug: string;
      role: string;
    }>;
  };
  orders: {
    ltvNetIdr: number;
    paidOrderCount: number;
    giftsSentCount: number;
    giftsReceivedCount: number;
    membershipOrdersTotal: number;
    bookPurchasesTotal: number;
    membershipOrders: Array<{
      id: string;
      planName: string;
      months: number;
      status: string;
      priceIdr: number;
      subtotalIdr: number | null;
      isGift: boolean;
      giftDirection: "self" | "sent" | "received";
      buyerId: string | null;
      buyerName: string | null;
      buyerUsername: string | null;
      beneficiaryId: string | null;
      beneficiaryName: string | null;
      beneficiaryUsername: string | null;
      paidAt: string | null;
      createdAt: string;
    }>;
    bookPurchases: Array<{
      id: string;
      bookTitle: string;
      bookSlug: string;
      priceIdr: number;
      status: string;
      createdAt: string;
    }>;
  };
  reading: {
    shelfCount: number;
    shelfBreakdown: {
      wantToRead: number;
      reading: number;
      finished: number;
    };
    highlightCount: number;
    reviewCount: number;
    creatorPostCount: number;
    publishedPostCount: number;
    draftPostCount: number;
    validRoyaltySessionCount: number;
    totalSessionCount: number;
    avgWpm: number | null;
    recentSessions: Array<{
      id: string;
      bookTitle: string;
      bookSlug: string;
      durationSeconds: number;
      pagesRead: number;
      avgWpm: number;
      isValidForRoyalty: boolean;
      createdAt: string;
    }>;
    dailyReadingSeries: Array<{
      date: string;
      validMinutes: number;
      invalidMinutes: number;
      avgWpm: number | null;
    }>;
    recentHighlights: Array<{
      id: string;
      bookTitle: string;
      bookSlug: string;
      selectedText: string;
      note: string | null;
      createdAt: string;
    }>;
    recentReviews: Array<{
      id: string;
      bookTitle: string;
      bookSlug: string;
      ratingHalfSteps: number;
      content: string;
      createdAt: string;
    }>;
  };
  totalActiveSessions: number;
  sessions: Array<{
    id: string;
    ipAddress: string | null;
    userAgent: string | null;
    impersonatedBy: string | null;
    impersonatedByName: string | null;
    createdAt: string;
    expiresAt: string;
  }>;
  security: {
    activeDrmSuspension: {
      id: string;
      cycleNumber: number;
      status: string;
      reason: string;
      triggerCount: number;
      appealMessage: string | null;
      reviewNote: string | null;
      suspendedAt: string;
    } | null;
    drmSuspensionHistory: Array<{
      id: string;
      cycleNumber: number;
      status: string;
      reason: string;
      triggerCount: number;
      appealMessage: string | null;
      appealedAt: string | null;
      reviewNote: string | null;
      reviewedAt: string | null;
      reinstatedAt: string | null;
      suspendedAt: string;
    }>;
    recentDrmEventsTotal: number;
    recentDrmEvents: Array<{
      id: string;
      eventType: string;
      severity: string;
      createdAt: string;
    }>;
    banHistory: Array<{
      id: string;
      action: string;
      reason: string | null;
      banExpires: string | null;
      actorName: string | null;
      createdAt: string;
    }>;
    auditLogsTotal: number;
    auditLogs: AdminAuditLogDto[];
  };
};

// ---------------- Phase 3: Economics, Transactions & Escrow/WD DTOs ---------------- //

export type PublicEconomicRatesDto = {
  nakamaPlatformFeeBps: number;
  nakamaCreatorPoolBps: number;
  singlePurchasePlatformFeeBps: number;
  paidEventPlatformFeeBps: number;
  escrowClearanceDaysBook: number;
  minPayoutAmountIdr: number;
  updatedAt: string;
};

export type PlatformEconomicConfigDto = {
  id: string;
  nakamaPlatformFeeBps: number;
  nakamaCreatorPoolBps: number;
  singlePurchasePlatformFeeBps: number;
  paidEventPlatformFeeBps: number;
  defaultPhygitalCodeFeeIdr: number;
  escrowClearanceDaysBook: number;
  minPayoutAmountIdr: number;
  makerCheckerThresholdIdr: number;
  updatedByUserId: string | null;
  updatedByName?: string | null;
  createdAt: string;
};

export type AffiliateCampaignDto = {
  id: string;
  name: string;
  scope: "book" | "nakama";
  fundedBy: "studio" | "platform";
  bookId: string | null;
  bookTitle: string | null;
  bookSlug?: string | null;
  publisherId: string | null;
  publisherName: string | null;
  targetCommunityId: string | null;
  targetCommunityName: string | null;
  code: string;
  commissionBps: number;
  maxConversions: number;
  claimedConversions: number;
  status: "active" | "paused" | "exhausted" | "expired";
  startsAt: string;
  expiresAt: string | null;
  createdAt: string;
};

export type AdminTransactionsDailyPointDto = {
  date: string;
  nakamaNetIdr: number;
  bookNetIdr: number;
  taxIdr: number;
  issueCount: number;
};

export type AdminTransactionsSummaryDto = {
  grossIdr: number;
  taxIdr: number;
  netIdr: number;
  affiliateCommissionIdr: number;
  paidCount: number;
  pendingCount: number;
  failedCount: number;
  expiredCount: number;
  canceledCount: number;
  refundedCount: number;
  dailySeries: AdminTransactionsDailyPointDto[];
};

export type AdminMembershipOrderRowDto = {
  id: string;
  buyerId: string | null;
  buyerName: string;
  buyerEmail: string;
  beneficiaryId: string | null;
  beneficiaryName: string | null;
  beneficiaryUsername: string | null;
  isGift: boolean;
  planId: string;
  months: number;
  priceIdr: number;
  subtotalIdr: number | null;
  taxIdr: number | null;
  taxRateBps: number | null;
  platformFeeBpsSnapshot: number | null;
  affiliateCampaignId: string | null;
  affiliateCampaignCode: string | null;
  affiliateCommissionIdr: number;
  affiliateCalendarId: string | null;
  affiliateCalendarName: string | null;
  status: string;
  paidTransactionId: string | null;
  paidAt: string | null;
  accessRevokedAt: string | null;
  createdAt: string;
};

export type AdminBookPurchaseRowDto = {
  id: string;
  userId: string | null;
  buyerName: string;
  buyerEmail: string;
  bookId: string;
  bookTitle: string;
  bookSlug: string;
  priceIdr: number;
  subtotalIdr: number | null;
  taxIdr: number | null;
  taxRateBps: number | null;
  platformFeeBpsSnapshot: number | null;
  platformFeeIdr: number;
  affiliateFeeIdr: number;
  affiliateCampaignId: string | null;
  affiliateCampaignCode: string | null;
  affiliateCalendarName: string | null;
  netPublisherIdr: number;
  authorShareIdr: number;
  status: string;
  paymentMethod: string | null;
  paidTransactionId: string | null;
  paidAt: string | null;
  accessRevokedAt: string | null;
  createdAt: string;
};

export type AdminTransactionDetailDto = {
  kind: "membership" | "book";
  order: AdminMembershipOrderRowDto | AdminBookPurchaseRowDto;
  paymentEvents: Array<{
    transactionId: string;
    status: string;
    createdAt: string;
  }>;
  ledgerEntries: Array<{
    id: string;
    walletAccountId: string;
    walletOwnerType: string;
    walletOwnerLabel: string | null;
    bucket: "pending_escrow" | "available_balance" | "held_for_payout";
    entryType: string;
    amountIdr: number;
    note: string | null;
    releaseEligibleAt: string | null;
    releasedAt: string | null;
    createdAt: string;
  }>;
};

export type AdminRoyaltyAllocationRowDto = {
  recipientKey: string;
  recipientType: "publisher" | "author";
  recipientLabel: string;
  publisherId: string | null;
  authorUserId: string | null;
  validMinutesRecipient: number;
  sharePercent: number;
  nakamaShareIdr: number;
  status: "draft" | "locked" | "paid";
  lockedAt: string | null;
};

export type AdminRoyaltyPreviewDto = {
  periodMonth: string;
  isLocked: boolean;
  canLock: boolean;
  lockBlockedReason: string | null;
  netNakamaRevenueIdr: number;
  nakamaPlatformFeeBps: number;
  creatorPoolIdr: number;
  validMinutesPlatform: number;
  orphanMinutesExcluded: number;
  allocations: AdminRoyaltyAllocationRowDto[];
};

export type AdminWalletAccountDto = {
  id: string;
  ownerType:
    "platform" | "nakama_pool" | "publisher" | "author" | "community_calendar";
  ownerId: string;
  ownerLabel: string | null;
  pendingEscrowIdr: number;
  availableBalanceIdr: number;
  heldForPayoutIdr: number;
  updatedAt: string;
};

export type AdminWalletLedgerEntryDto = {
  id: string;
  walletAccountId: string;
  bucket: "pending_escrow" | "available_balance" | "held_for_payout";
  entryType: string;
  amountIdr: number;
  referenceType: string;
  referenceId: string;
  note: string | null;
  releaseEligibleAt: string | null;
  releasedAt: string | null;
  createdAt: string;
};

export type AdminPayoutBankAccountDto = {
  id: string;
  ownerType: "publisher" | "author" | "community_calendar";
  ownerId: string;
  ownerLabel: string | null;
  bankCode: string;
  bankName: string;
  accountNumberLast4: string;
  accountHolderName: string;
  verificationStatus: "pending" | "verified" | "rejected";
  rejectionReason: string | null;
  verifiedAt: string | null;
  createdAt: string;
};

export type AdminPayoutDisbursementDto = {
  id: string;
  walletAccountId: string;
  walletOwnerLabel: string | null;
  walletOwnerType: string;
  bankAccountId: string;
  bankName: string;
  accountNumberLast4: string;
  accountHolderName: string;
  amountIdr: number;
  transferFeeIdr: number;
  requiresMakerChecker: boolean;
  status: "pending" | "approved" | "processing" | "completed" | "rejected";
  executionMode: "manual_ref" | "midtrans_iris" | "xendit_disbursement";
  referenceNumber: string | null;
  gatewayTransactionId: string | null;
  rejectionReason: string | null;
  requestedByUserId: string | null;
  approvedByUserId: string | null;
  processedByUserId: string | null;
  processingStartedAt: string | null;
  processedAt: string | null;
  createdAt: string;
};

export type AdminCashReconciliationDto = {
  platformRevenueIdr: number;
  nakamaPoolReserveIdr: number;
  partnerPendingEscrowIdr: number;
  partnerAvailableBalanceIdr: number;
  partnerHeldForPayoutIdr: number;
  totalCustodyIdr: number;
  escrowMaturity: {
    maturedNowIdr: number;
    maturedNowCount: number;
    dueWithin24hIdr: number;
    dueLaterIdr: number;
  };
  pendingCounts: {
    pendingBankAccounts: number;
    pendingDisbursements: number;
    processingDisbursements: number;
  };
};

export type PartnerFinanceOverviewDto = {
  wallet: AdminWalletAccountDto;
  rates: PublicEconomicRatesDto;
  bankAccounts: AdminPayoutBankAccountDto[];
  disbursements: AdminPayoutDisbursementDto[];
  entries: AdminWalletLedgerEntryDto[];
  entriesMeta: AdminPageMeta;
};

// ---------------- Digital Catalog & Partner Ecosystem DTOs ---------------- //

export type AdminCatalogPolicyChartPointDto = {
  policy: BookDistributionModel;
  label: string;
  activeCount: number;
  archivedCount: number;
  totalReads: number;
};

export type AdminCatalogSummaryDto = {
  totalBooks: number;
  activeBooksCount: number;
  freeOpenCount: number;
  nakamaCount: number;
  singlePurchaseCount: number;
  weeklyBulletinCount: number;
  archivedCount: number;
  orphanCount: number;
  orphanPublisherCount: number;
  orphanAuthorCount: number;
  totalReads: number;
  policyDistribution: AdminCatalogPolicyChartPointDto[];
};

export type AdminCatalogBookRowDto = {
  id: string;
  slug: string;
  title: string;
  author: string;
  authorUserId: string | null;
  authorUsername: string | null;
  coverUrl: string;
  coverColor: string;
  publisherId: string | null;
  publisherName: string | null;
  publisherSlug: string | null;
  digitalPolicy: BookDistributionModel;
  accessTier: "free" | "premium";
  digitalPriceIdr: number | null;
  authorRoyaltyShareBps: number | null;
  securityLevel: string;
  isWeeklyBulletin: boolean;
  bulletinExcerpt: string | null;
  isArchived: boolean;
  publishedYear: number;
  genres: string[];
  readCount: number;
  ratingAvg: number;
  ratingCount: number;
  shareCount: number;
  chaptersCount: number;
  audioChaptersCount: number;
  isbn: string | null;
  createdAt: string;
};

export type AdminCatalogChapterSummaryDto = {
  id: string;
  chapterNumber: number;
  titleId: string;
  titleEn: string | null;
  isBlueprintSummary: boolean;
  hasAudio: boolean;
  audioDurationSec: number | null;
  wordCount: number;
  createdAt: string;
};

export type AdminCatalogPublisherOptionDto = {
  id: string;
  slug: string;
  name: string;
  verificationStatus: PublisherVerificationStatus;
};

export type AdminCatalogBookDetailDto = AdminCatalogBookRowDto & {
  synopsis: string;
  categories: string[];
  collectionName: string | null;
  availableLanguages: string[];
  pageCount: number;
  readingMinutes: number;
  audioDurationMinutes: number;
  authorAccountName: string | null;
  authorAccountEmail: string | null;
  chapters: AdminCatalogChapterSummaryDto[];
  recentAuditLogs: AdminAuditLogDto[];
  publisherOptions: AdminCatalogPublisherOptionDto[];
};

export type AdminPartnerMemberDto = {
  id: string;
  userId: string;
  name: string;
  email: string;
  username: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  banned: boolean;
  role: string;
  createdAt: string;
};

export type AdminPartnerPublisherRowDto = {
  id: string;
  slug: string;
  name: string;
  countryCode: string;
  registrationType: string | null;
  registrationNumber: string | null;
  ikapiNumber: string | null;
  city: string | null;
  logoUrl: string | null;
  contactEmail: string | null;
  verificationStatus: PublisherVerificationStatus;
  rejectionReason: string | null;
  verifiedAt: string | null;
  booksCount: number;
  activeBooksCount: number;
  membersCount: number;
  hasVerificationDocuments: boolean;
  createdAt: string;
};

export type AdminPartnerAuthorRowDto = {
  id: string;
  userId: string;
  displayName: string;
  bio: string | null;
  portfolioUrl: string | null;
  avatarUrl: string | null;
  locationCity: string | null;
  socialLinks: Record<string, string | undefined> | null;
  claimedBookId: string | null;
  claimedBookTitle: string | null;
  claimedBookSlug: string | null;
  claimedBookCover: string | null;
  claimedBookAuthorUserId: string | null;
  status: "pending" | "verified" | "rejected";
  rejectionReason: string | null;
  reviewedByUserId: string | null;
  reviewerName: string | null;
  reviewNotes: string | null;
  userName: string | null;
  userEmail: string | null;
  userUsername: string | null;
  userAuthorStatus: AuthorStatus;
  userEmailVerified: boolean;
  userBanned: boolean;
  linkedBooksCount: number;
  hasVerificationDocuments: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AdminPartnerCommunityRowDto = {
  id: string;
  slug: string;
  name: string;
  type: string;
  city: string | null;
  avatarUrl: string | null;
  contactEmail: string | null;
  verificationStatus: "pending" | "verified" | "rejected";
  rejectionReason: string | null;
  eventsCount: number;
  followersCount: number;
  membersCount: number;
  creatorUserId: string | null;
  creatorName: string | null;
  creatorEmail: string | null;
  hasVerificationDocuments: boolean;
  createdAt: string;
};

export type AdminPartnersSummaryDto = {
  publishers: {
    total: number;
    pending: number;
    verified: number;
    rejected: number;
  };
  authors: {
    total: number;
    pending: number;
    verified: number;
    rejected: number;
  };
  communities: {
    total: number;
    pending: number;
    verified: number;
    rejected: number;
  };
  totalPendingQueue: number;
  pillarStatusChart: Array<{
    pillar: string;
    pending: number;
    verified: number;
    rejected: number;
  }>;
  publisherCountries: Array<{
    countryCode: string;
    count: number;
  }>;
};

export type AdminPartnerLinkedBookDto = {
  id: string;
  slug: string;
  title: string;
  author: string;
  coverUrl: string;
  coverColor: string;
  publishedYear: number;
  genres: string[];
  digitalPolicy: BookDistributionModel;
  isArchived: boolean;
  publisherName: string | null;
  createdAt: string;
};

export type AdminPartnerPublisherDossierDto = AdminPartnerPublisherRowDto & {
  description: string | null;
  address: string | null;
  headerImageUrl: string | null;
  socialLinks: Record<string, string | undefined> | null;
  verificationDocuments: VerificationDocumentDto[];
  topics: string[];
  isAcceptingSubmissions: boolean;
  submissionGuidelines: string | null;
  members: AdminPartnerMemberDto[];
  recentBooks: AdminPartnerLinkedBookDto[];
  recentAuditLogs: AdminAuditLogDto[];
};

export type AdminPartnerAuthorDossierDto = AdminPartnerAuthorRowDto & {
  verificationDocuments: VerificationDocumentDto[];
  linkedBooks: AdminPartnerLinkedBookDto[];
  recentAuditLogs: AdminAuditLogDto[];
};

export type AdminPartnerCommunityDossierDto = AdminPartnerCommunityRowDto & {
  description: string;
  coverUrl: string | null;
  socialLinks: Record<string, string | undefined> | null;
  verificationDocuments: VerificationDocumentDto[];
  members: AdminPartnerMemberDto[];
  recentAuditLogs: AdminAuditLogDto[];
};

// Events, UGC Moderation & DRM DTOs

export type AdminEventRowDto = {
  id: string;
  slug: string;
  title: string;
  calendarId: string;
  calendarName: string;
  calendarSlug: string;
  calendarAvatarUrl?: string | null;
  calendarVerificationStatus?: string;
  bookId?: string | null;
  bookTitle?: string | null;
  bookSlug?: string | null;
  bookCoverUrl?: string | null;
  visibility?: string;
  status: string;
  format: string;
  locationCity: string | null;
  startAt: string;
  rsvpCount: number;
  checkinCount: number;
  openReportsCount: number;
  createdAt: string;
};

export type AdminEventsSummaryDto = {
  totalEvents: number;
  pendingReviewCount: number;
  publishedCount: number;
  canceledCount: number;
  openReportsCount: number;
};

export type AdminEventsListResponse =
  AdminPaginatedResponse<AdminEventRowDto> & {
    summary?: AdminEventsSummaryDto;
  };

export type AdminEventReportRowDto = {
  id: string;
  eventId: string;
  eventTitle: string;
  eventSlug: string;
  eventStatus: string;
  calendarId?: string;
  calendarName?: string;
  reporterUserId: string;
  reporterName: string;
  reporterUsername?: string | null;
  reporterEmail: string;
  reporterAvatarUrl?: string | null;
  reason: string;
  status: "open" | "resolved" | "dismissed";
  resolutionNote: string | null;
  resolvedByName?: string | null;
  resolvedAt: string | null;
  createdAt: string;
};

export type AdminBookReviewModerationRowDto = {
  id: string;
  bookId: string;
  bookTitle: string;
  bookSlug: string;
  bookCoverUrl?: string | null;
  userId: string;
  userName: string;
  userUsername?: string | null;
  userEmail: string;
  userAvatarUrl?: string | null;
  ratingHalfSteps: number;
  editionTierReviewed?: string;
  isVerifiedReader?: boolean;
  content: string;
  createdAt: string;
};

export type AdminParagraphCommentModerationRowDto = {
  id: string;
  bookId?: string;
  bookSlug?: string;
  bookCoverUrl?: string | null;
  chapterId: string;
  chapterNumber?: number;
  chapterTitle: string;
  bookTitle: string;
  paragraphIndex: number;
  userId: string;
  userName: string;
  userUsername?: string | null;
  userEmail: string;
  userAvatarUrl?: string | null;
  content: string;
  createdAt: string;
};

export type AdminFeedModerationKind = "creator_post" | "quote" | "session";
export type AdminFeedModerationPostType =
  "note" | "article" | "quote" | "session";

export type AdminCreatorPostModerationRowDto = {
  id: string;
  kind?: AdminFeedModerationKind;
  postType: AdminFeedModerationPostType;
  status: "draft" | "published" | "unpublished";
  title: string | null;
  excerpt: string | null;
  bodyText?: string | null;
  hasSpoiler?: boolean;
  bookId?: string | null;
  bookTitle?: string | null;
  bookSlug?: string | null;
  bookCoverUrl?: string | null;
  authorUserId: string;
  authorName: string;
  authorUsername: string | null;
  authorAvatarUrl?: string | null;
  authorIsVerified?: boolean;
  createdAt: string;
};

export type AdminContentReportRowDto = {
  id: string;
  targetType: "post" | "reply" | "quote" | "session";
  targetId: string;
  targetPreview: string | null;
  targetStatus: string | null;
  targetAuthorUserId: string | null;
  targetAuthorName: string | null;
  targetAuthorUsername: string | null;
  targetAuthorAvatarUrl: string | null;
  reporterUserId: string;
  reporterName: string;
  reporterUsername: string | null;
  reporterEmail: string;
  reporterAvatarUrl: string | null;
  reason: string;
  details: string | null;
  status: "open" | "resolved" | "dismissed";
  resolutionNote: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  createdAt: string;
};

export type AdminModerationSummaryDto = {
  openReportsCount: number;
  reviewsCount: number;
  commentsCount: number;
  publishedFeedCount: number;
};

export type {
  PrintEconomicsResult,
  PrintTierResult,
  SimulatePrintInput,
} from "../print-economics.js";

/**
 * Canonical identity of any followable account surface (reader/author, publisher,
 * community). Every list row, card, or picker that shows one of these entities maps
 * its endpoint DTO into this shape first, then renders it with the shared
 * `EntityAvatar`, `EntityName`, and `EntityFollowButton` components.
 */
export type EntityKind = "user" | "publisher" | "community";

export type EntityIdentityDto = {
  kind: EntityKind;
  id: string;
  name: string;
  /** Username for users, slug for publishers and communities. */
  handle: string;
  avatarUrl: string | null;
  isVerified: boolean;
  followerCount: number;
  isFollowing: boolean;
};
