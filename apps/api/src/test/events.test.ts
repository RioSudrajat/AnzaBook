import { describe, expect, it } from "vitest";
import { agent, originHeader, setRole, signUp } from "./helpers";

describe("Community Calendars & Events API", () => {
  it("allows users to apply for a calendar and admins to verify it", async () => {
    const creator = agent();
    await signUp(creator, "Pegiat Komunitas");

    const calSlug = `klub-diskusi-senja-${Date.now()}`;
    const calPayload = {
      name: "Klub Diskusi Senja",
      slug: calSlug,
      type: "community",
      description: "Komunitas diskusi buku dan literasi alternatif senja.",
      city: "Jakarta Selatan",
    };

    const createRes = await creator
      .post("/api/events/calendars")
      .set(originHeader)
      .send(calPayload);

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.slug).toBe(calSlug);
    expect(createRes.body.data.verificationStatus).toBe("pending");

    // Admin verifies calendar
    const adminClient = agent();
    const adminEmail = await signUp(adminClient, "Admin Moderator");
    await setRole(adminEmail, "admin");

    const verifyRes = await adminClient
      .patch(`/api/events/calendars/${createRes.body.data.slug}/verify`)
      .set(originHeader)
      .send({ status: "verified" });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verificationStatus).toBe("verified");
  });

  it("creates an event with optional featuredWork (film) and enforces 1km pin limit", async () => {
    const hostClient = agent();
    const hostEmail = await signUp(hostClient, "Host Penulis");
    await setRole(hostEmail, "admin"); // admin can publish directly

    const sinemaSlug = `sinema-aksara-${Date.now()}`;
    const calRes = await hostClient
      .post("/api/events/calendars")
      .set(originHeader)
      .send({
        name: "Sinema & Aksara",
        slug: sinemaSlug,
        type: "community",
        description: "Diskusi adaptasi naskah.",
      });

    const calendarId = calRes.body.data.id;

    // Out of bounds pin (> 1km)
    const invalidPinRes = await hostClient
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId,
        title: "Bedah Naskah ke Film",
        description: "Sesi diskusi mendalam naskah skenario.",
        coverUrl: "https://example.com/banner.jpg",
        themePreset: "midnight_ink",
        visibility: "public",
        eventType: "film_discussion",
        format: "offline",
        venueName: "Perpustakaan Cikini",
        venueAddress: "Taman Ismail Marzuki",
        latitude: -6.22,
        longitude: 106.84,
        placeSourceLat: -6.19,
        placeSourceLng: 106.83, // >3 km away
        startsAt: new Date(Date.now() + 86400000).toISOString(),
        endsAt: new Date(Date.now() + 90000000).toISOString(),
      });

    expect([400, 422]).toContain(invalidPinRes.status);

    // Valid event with featuredWork
    const validEventRes = await hostClient
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId,
        title: "Bedah Naskah ke Film: Laut Bercerita",
        description:
          "Sesi diskusi adaptasi naskah Leila Chudori ke layar sinema.",
        coverUrl: "https://example.com/banner.jpg",
        themePreset: "midnight_ink",
        visibility: "public",
        eventType: "film_discussion",
        format: "offline",
        district: "Kecamatan Menteng",
        city: "Jakarta Pusat",
        venueName: "Taman Ismail Marzuki",
        venueAddress: "Jl. Cikini Raya No.73",
        hideAddressUntilApproved: true,
        latitude: -6.1895,
        longitude: 106.8385,
        placeSourceLat: -6.1895,
        placeSourceLng: 106.8385,
        startsAt: new Date(Date.now() + 86400000).toISOString(),
        endsAt: new Date(Date.now() + 93600000).toISOString(),
        featuredWork: {
          mediaType: "film",
          title: "Laut Bercerita",
          creator: "Pritagita Arianegara",
        },
        requiresApproval: true,
        capacity: 25,
      });

    expect(validEventRes.status).toBe(201);
    expect(validEventRes.body.data.slug).toContain("bedah-naskah-ke-film");
    expect(validEventRes.body.data.featuredWork?.mediaType).toBe("film");
  });

  it("masks exact venue address and meeting URL until approved (privacy gating)", async () => {
    const hostClient = agent();
    const hostEmail = await signUp(hostClient, "Host Komunitas Rahasia");
    await setRole(hostEmail, "admin");

    const calRes = await hostClient
      .post("/api/events/calendars")
      .set(originHeader)
      .send({
        name: "Ruang Rahasia",
        slug: `ruang-rahasia-${Date.now()}`,
      });

    const eventRes = await hostClient
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calRes.body.data.id,
        title: "Kumpul Diskusi Terbatas",
        description: "Sesi diskusi tertutup untuk anggota terpilih.",
        coverUrl: "https://example.com/banner.jpg",
        format: "offline",
        district: "Kecamatan Setiabudi",
        city: "Jakarta Selatan",
        venueName: "Menara Rajawali Lt. 12",
        venueAddress: "Jl. DR. Ide Anak Agung Gde Agung Lot 5.1",
        hideAddressUntilApproved: true,
        requiresApproval: true,
        latitude: -6.2284,
        longitude: 106.8353,
        startsAt: new Date(Date.now() + 100000000).toISOString(),
        endsAt: new Date(Date.now() + 110000000).toISOString(),
        capacity: 10,
      });

    const eventSlug = eventRes.body.data.slug;

    // Anonymous visitor
    const anonClient = agent();
    const anonDetail = await anonClient.get(`/api/events/${eventSlug}`);
    expect(anonDetail.status).toBe(200);
    expect(anonDetail.body.data.isAddressHidden).toBe(true);
    expect(anonDetail.body.data.venueName).toBeNull();
    expect(anonDetail.body.data.venueAddress).toBeNull();
    expect(anonDetail.body.data.district).toBe("Kecamatan Setiabudi");
    expect(anonDetail.body.data.city).toBe("Jakarta Selatan");

    // Regular attendee signs up & RSVPs
    const attendeeClient = agent();
    await signUp(attendeeClient, "Peserta Rahasia");

    const rsvpRes = await attendeeClient
      .post(`/api/events/${eventSlug}/rsvp`)
      .set(originHeader)
      .send({ note: "Saya ingin bergabung sesi ini." });

    expect(rsvpRes.status).toBe(201);
    expect(rsvpRes.body.data.status).toBe("pending_approval");

    // Detail while pending_approval still hides exact address
    const pendingDetail = await attendeeClient.get(`/api/events/${eventSlug}`);
    expect(pendingDetail.body.data.isAddressHidden).toBe(true);
    expect(pendingDetail.body.data.venueName).toBeNull();

    // Host approves attendee
    const approveRes = await hostClient
      .post(`/api/events/${eventSlug}/rsvp/${rsvpRes.body.data.id}/approve`)
      .set(originHeader)
      .send();

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe("going");

    // Detail once approved reveals exact venue address
    const approvedDetail = await attendeeClient.get(`/api/events/${eventSlug}`);
    expect(approvedDetail.body.data.isAddressHidden).toBe(false);
    expect(approvedDetail.body.data.venueName).toBe("Menara Rajawali Lt. 12");
    expect(approvedDetail.body.data.venueAddress).toContain("Gde Agung");
  });

  it("handles capacity waitlist and auto-promotes waitlisted user upon cancellation", async () => {
    const host = agent();
    const hostEmail = await signUp(host, "Host Kuota");
    await setRole(hostEmail, "admin");

    const calRes = await host
      .post("/api/events/calendars")
      .set(originHeader)
      .send({
        name: "Sesi Satu Kursi",
        slug: `sesi-satu-kursi-${Date.now()}`,
      });

    const eventRes = await host
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calRes.body.data.id,
        title: "Sesi Eksklusif 1 Kursi",
        description: "Hanya satu peserta yang dapat bergabung.",
        coverUrl: "https://example.com/banner.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/one-seat",
        startsAt: new Date(Date.now() + 200000000).toISOString(),
        endsAt: new Date(Date.now() + 210000000).toISOString(),
        capacity: 1,
        requiresApproval: false,
        allowWaitlist: true,
      });

    const slug = eventRes.body.data.slug;

    // First attendee: gets "going"
    const user1 = agent();
    await signUp(user1, "Peserta Pertama");
    const rsvp1 = await user1
      .post(`/api/events/${slug}/rsvp`)
      .set(originHeader)
      .send({});
    expect(rsvp1.status).toBe(201);
    expect(rsvp1.body.data.status).toBe("going");

    // Second attendee: gets "waitlisted"
    const user2 = agent();
    await signUp(user2, "Peserta Kedua");
    const rsvp2 = await user2
      .post(`/api/events/${slug}/rsvp`)
      .set(originHeader)
      .send({});
    expect(rsvp2.status).toBe(201);
    expect(rsvp2.body.data.status).toBe("waitlisted");

    // Check onlineMeetingUrl privacy: user1 gets it, user2 does not
    const detail1 = await user1.get(`/api/events/${slug}`);
    expect(detail1.body.data.onlineMeetingUrl).toBe(
      "https://meet.google.com/one-seat",
    );

    const detail2 = await user2.get(`/api/events/${slug}`);
    expect(detail2.body.data.onlineMeetingUrl).toBeNull();

    // User1 cancels -> user2 is automatically promoted to "going"
    const cancelRes = await user1
      .delete(`/api/events/${slug}/rsvp`)
      .set(originHeader)
      .send();
    expect(cancelRes.status).toBe(200);

    const detail2After = await user2.get(`/api/events/${slug}`);
    expect(detail2After.body.data.userRsvpStatus).toBe("going");
    expect(detail2After.body.data.onlineMeetingUrl).toBe(
      "https://meet.google.com/one-seat",
    );

    // Check-in user2 by checkinCode
    const checkInRes = await host
      .post(`/api/events/${slug}/check-in`)
      .set(originHeader)
      .send({ checkinCode: detail2After.body.data.userRsvp?.checkinCode });

    expect(checkInRes.status).toBe(200);
    expect(checkInRes.body.data.checkedInAt).toBeTruthy();
  });

  it("allows attendees to submit reports against an event", async () => {
    const host = agent();
    const hostEmail = await signUp(host, "Host Report");
    await setRole(hostEmail, "admin");

    const calRes = await host
      .post("/api/events/calendars")
      .set(originHeader)
      .send({
        name: "Kalender Report",
        slug: `kalender-report-${Date.now()}`,
      });

    const eventRes = await host
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calRes.body.data.id,
        title: "Acara Dicurigai",
        description: "Acara yang memuat konten tidak pantas.",
        coverUrl: "https://example.com/banner.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/report",
        startsAt: new Date(Date.now() + 300000000).toISOString(),
        endsAt: new Date(Date.now() + 310000000).toISOString(),
      });

    const reporter = agent();
    await signUp(reporter, "Pelapor Acara");

    const reportRes = await reporter
      .post(`/api/events/${eventRes.body.data.slug}/report`)
      .set(originHeader)
      .send({ reason: "Informasi acara menyesatkan dan berpotensi spam." });

    expect(reportRes.status).toBe(201);
    expect(reportRes.body.data.success).toBe(true);
  });

  it("distinguishes upcoming events from user registered events (filter=my_rsvps)", async () => {
    const host = agent();
    const hostEmail = await signUp(host, "Host Filter Test");
    await setRole(hostEmail, "admin");

    const calRes = await host
      .post("/api/events/calendars")
      .set(originHeader)
      .send({
        name: "Kalender Filter",
        slug: `kalender-filter-${Date.now()}`,
      });

    const calId = calRes.body.data.id;

    // Event 1
    const ev1Res = await host
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calId,
        title: "Acara Satu Terdaftar",
        description: "Deskripsi acara pertama.",
        coverUrl: "https://example.com/banner1.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/ev1",
        startsAt: new Date(Date.now() + 400000000).toISOString(),
        endsAt: new Date(Date.now() + 410000000).toISOString(),
      });

    // Event 2
    const ev2Res = await host
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calId,
        title: "Acara Dua Publik",
        description: "Deskripsi acara kedua.",
        coverUrl: "https://example.com/banner2.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/ev2",
        startsAt: new Date(Date.now() + 500000000).toISOString(),
        endsAt: new Date(Date.now() + 510000000).toISOString(),
      });

    const slug1 = ev1Res.body.data.slug;
    const slug2 = ev2Res.body.data.slug;

    // User A signs up and RSVPs ONLY to Event 1
    const userA = agent();
    await signUp(userA, "Peserta A");
    const rsvpA = await userA
      .post(`/api/events/${slug1}/rsvp`)
      .set(originHeader)
      .send({});
    expect(rsvpA.status).toBe(201);

    // User A checks upcoming: sees both
    const upcomingRes = await userA.get(
      `/api/events?filter=upcoming&calendarSlug=${calRes.body.data.slug}`,
    );
    const upcomingSlugs = upcomingRes.body.data.map(
      (e: { slug: string }) => e.slug,
    );
    expect(upcomingSlugs).toContain(slug1);
    expect(upcomingSlugs).toContain(slug2);

    // User A checks my_rsvps: sees ONLY Event 1
    const myRsvpsRes = await userA.get("/api/events?filter=my_rsvps");
    const myRsvpsSlugs = myRsvpsRes.body.data.map(
      (e: { slug: string }) => e.slug,
    );
    expect(myRsvpsSlugs).toContain(slug1);
    expect(myRsvpsSlugs).not.toContain(slug2);
    expect(myRsvpsRes.body.data[0].userRsvpStatus).toBe("going");

    // User B (no RSVPs) checks my_rsvps: gets 0 events
    const userB = agent();
    await signUp(userB, "Peserta B");
    const userBRes = await userB.get("/api/events?filter=my_rsvps");
    expect(userBRes.body.data).toHaveLength(0);

    // Anonymous checks my_rsvps: gets 0 events
    const anon = agent();
    const anonRes = await anon.get("/api/events?filter=my_rsvps");
    expect(anonRes.body.data).toHaveLength(0);

    // User A cancels RSVP -> my_rsvps no longer contains Event 1
    await userA.delete(`/api/events/${slug1}/rsvp`).set(originHeader).send();
    const myRsvpsAfterCancel = await userA.get("/api/events?filter=my_rsvps");
    const afterCancelSlugs = myRsvpsAfterCancel.body.data.map(
      (e: { slug: string }) => e.slug,
    );
    expect(afterCancelSlugs).not.toContain(slug1);
  });

  it("allows host to manage events: publish immediately, filter=hosting, update, attendees, and delete", async () => {
    const host = agent();
    await signUp(host, "Host Mandiri");

    // Host creates calendar
    const calSlug = `klub-mandiri-${Date.now()}`;
    const calRes = await host
      .post("/api/events/calendars")
      .set(originHeader)
      .send({
        name: "Klub Mandiri",
        slug: calSlug,
      });
    expect(calRes.status).toBe(201);
    const calId = calRes.body.data.id;

    // Admin verifies calendar so that non-admin host can publish public events
    const admin = agent();
    const adminEmail = await signUp(admin, "Admin Verifier Mandiri");
    await setRole(adminEmail, "admin");
    await admin
      .patch(`/api/events/calendars/${calSlug}/verify`)
      .set(originHeader)
      .send({ status: "verified" });

    // Host creates event -> MUST be published immediately
    const evRes = await host
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calId,
        title: "Temu Komunitas Mandiri",
        description: "Diskusi pertama kami.",
        coverUrl: "https://example.com/banner-mandiri.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/mandiri",
        startsAt: new Date(Date.now() + 600000000).toISOString(),
        endsAt: new Date(Date.now() + 610000000).toISOString(),
        requiresApproval: true,
      });
    expect(evRes.status).toBe(201);
    expect(evRes.body.data.status).toBe("published");
    const slug = evRes.body.data.slug;

    // Check upcoming feed -> event is visible to everyone
    const upcomingRes = await host.get(
      `/api/events?filter=upcoming&calendarSlug=${calSlug}`,
    );
    const upcomingSlugs = upcomingRes.body.data.map(
      (e: { slug: string }) => e.slug,
    );
    expect(upcomingSlugs).toContain(slug);

    // Check hosting feed -> host sees it in hosting tab
    const hostingRes = await host.get("/api/events?filter=hosting");
    const hostingSlugs = hostingRes.body.data.map(
      (e: { slug: string }) => e.slug,
    );
    expect(hostingSlugs).toContain(slug);
    expect(hostingRes.body.data[0].canManage).toBe(true);

    // Another user applies
    const attendee = agent();
    await signUp(attendee, "Calon Peserta");
    const rsvpRes = await attendee
      .post(`/api/events/${slug}/rsvp`)
      .set(originHeader)
      .send({});
    expect(rsvpRes.status).toBe(201);
    expect(rsvpRes.body.data.status).toBe("pending_approval");
    const rsvpId = rsvpRes.body.data.id;

    // Host views attendee list
    const attendeesRes = await host.get(`/api/events/${slug}/attendees`);
    expect(attendeesRes.status).toBe(200);
    expect(attendeesRes.body.data).toHaveLength(1);
    expect(attendeesRes.body.data[0].userName).toBe("Calon Peserta");

    // Host rejects attendee
    const rejectRes = await host
      .post(`/api/events/${slug}/rsvp/${rsvpId}/reject`)
      .set(originHeader)
      .send({});
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.status).toBe("rejected");

    // Host updates event title
    const updateRes = await host
      .patch(`/api/events/${slug}`)
      .set(originHeader)
      .send({ title: "Temu Komunitas Mandiri - Edisi Revisi" });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.title).toBe(
      "Temu Komunitas Mandiri - Edisi Revisi",
    );

    // Host deletes event
    const delRes = await host
      .delete(`/api/events/${slug}`)
      .set(originHeader)
      .send();
    expect(delRes.status).toBe(200);

    // After deletion, event is gone
    const getRes = await host.get(`/api/events/${slug}`);
    expect(getRes.status).toBe(404);
  });

  it("excludes private_link events from public directory (GET /api/events)", async () => {
    const admin = agent();
    const adminEmail = await signUp(admin, "Admin Privacy");
    await setRole(adminEmail, "admin");

    const calRes = await admin
      .post("/api/events/calendars")
      .set(originHeader)
      .send({
        name: "Kalender Privacy Test",
        slug: `cal-privacy-${Date.now()}`,
      });
    const calId = calRes.body.data.id;

    // Create private_link event
    const privateRes = await admin
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calId,
        title: "Acara Private Link Rahasia",
        description: "Acara ini tidak boleh bocor ke publik.",
        coverUrl: "https://example.com/banner-priv.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/private",
        visibility: "private_link",
        startsAt: new Date(Date.now() + 700000000).toISOString(),
        endsAt: new Date(Date.now() + 710000000).toISOString(),
      });
    expect(privateRes.status).toBe(201);
    const privateSlug = privateRes.body.data.slug;

    // Create public event
    const publicRes = await admin
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calId,
        title: "Acara Publik Terbuka",
        description: "Acara ini terbuka untuk semua orang.",
        coverUrl: "https://example.com/banner-pub.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/public",
        visibility: "public",
        startsAt: new Date(Date.now() + 720000000).toISOString(),
        endsAt: new Date(Date.now() + 730000000).toISOString(),
      });
    expect(publicRes.status).toBe(201);
    const publicSlug = publicRes.body.data.slug;

    // Anonymous visitor queries public directory
    const anon = agent();
    const listRes = await anon.get(
      `/api/events?calendarSlug=${calRes.body.data.slug}`,
    );
    expect(listRes.status).toBe(200);
    const slugs = listRes.body.data.map((e: { slug: string }) => e.slug);
    expect(slugs).toContain(publicSlug);
    expect(slugs).not.toContain(privateSlug);

    // Another normal user queries public directory
    const normalUser = agent();
    await signUp(normalUser, "User Biasa");
    const userListRes = await normalUser.get(
      `/api/events?calendarSlug=${calRes.body.data.slug}`,
    );
    const userSlugs = userListRes.body.data.map(
      (e: { slug: string }) => e.slug,
    );
    expect(userSlugs).toContain(publicSlug);
    expect(userSlugs).not.toContain(privateSlug);

    // But private_link is directly accessible by its slug
    const directRes = await anon.get(`/api/events/${privateSlug}`);
    expect(directRes.status).toBe(200);
    expect(directRes.body.data.title).toBe("Acara Private Link Rahasia");
  });

  it("rejects public events if calendar is unverified with HTTP 403 CALENDAR_NOT_VERIFIED", async () => {
    const creator = agent();
    await signUp(creator, "Creator Non Admin");

    const calRes = await creator
      .post("/api/events/calendars")
      .set(originHeader)
      .send({
        name: "Kalender Belum Diverifikasi",
        slug: `unverified-cal-${Date.now()}`,
      });
    expect(calRes.status).toBe(201);
    expect(calRes.body.data.verificationStatus).toBe("pending");
    const calendarId = calRes.body.data.id;

    // Try to create public event -> should fail with 403 CALENDAR_NOT_VERIFIED
    const failRes = await creator
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId,
        title: "Acara Publik Tidak Sah",
        description: "Mencoba membuat acara publik dari kalender pending.",
        coverUrl: "https://example.com/banner-unverified.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/test",
        visibility: "public",
        startsAt: new Date(Date.now() + 800000000).toISOString(),
        endsAt: new Date(Date.now() + 810000000).toISOString(),
      });
    expect(failRes.status).toBe(403);
    expect(failRes.body.error.code).toBe("CALENDAR_NOT_VERIFIED");

    // But creating private_link event is allowed even when pending
    const privRes = await creator
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId,
        title: "Acara Internal Kalender",
        description: "Acara tautan pribadi tetap diizinkan.",
        coverUrl: "https://example.com/banner-unverified.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/test-priv",
        visibility: "private_link",
        startsAt: new Date(Date.now() + 800000000).toISOString(),
        endsAt: new Date(Date.now() + 810000000).toISOString(),
      });
    expect(privRes.status).toBe(201);
    expect(privRes.body.data.visibility).toBe("private_link");
  });

  it("returns proper array of LocationSuggestionDto[] for location suggestions", async () => {
    const userClient = agent();
    await signUp(userClient, "User Cari Lokasi");

    const res = await userClient.get("/api/events/locations/suggestions");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);

    const first = res.body.data[0];
    expect(first).toHaveProperty("id");
    expect(first).toHaveProperty("name");
    expect(first).toHaveProperty("address");
    expect(first).toHaveProperty("city");
    expect(first).toHaveProperty("latitude");
    expect(first).toHaveProperty("longitude");
    expect(first).toHaveProperty("mapsUrl");
    expect(first).toHaveProperty("source");
    expect(["partner_store", "recent_venue"]).toContain(first.source);
  });

  it("unlocks sample reading access (chapter 1 and 2) for attendees with going RSVP on linked book event", async () => {
    // 1. Get book id for nakama_subscription book "sains-logika-seni-hidup-bermutu"
    const bookSlug = "sains-logika-seni-hidup-bermutu";
    const anon = agent();
    const bookRes = await anon.get(`/api/books/${bookSlug}`);
    expect(bookRes.status).toBe(200);
    const bookId = bookRes.body.data.id;

    // 2. Admin creates a verified calendar and an event linked to bookId
    const admin = agent();
    const adminEmail = await signUp(admin, "Admin Bedah Buku");
    await setRole(adminEmail, "admin");

    const calRes = await admin
      .post("/api/events/calendars")
      .set(originHeader)
      .send({
        name: "Klub Bedah Buku",
        slug: `klub-bedah-buku-${Date.now()}`,
      });
    const calendarId = calRes.body.data.id;

    const eventRes = await admin
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId,
        bookId,
        title: "Sesi Diskusi: Sains Logika Seni Hidup Bermutu",
        description: "Membahas bab 1 dan bab 2 buku bersama komunitas.",
        coverUrl: "https://example.com/banner-book.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/bedah-buku",
        visibility: "public",
        startsAt: new Date(Date.now() + 900000000).toISOString(),
        endsAt: new Date(Date.now() + 910000000).toISOString(),
      });
    expect(eventRes.status).toBe(201);
    const eventSlug = eventRes.body.data.slug;

    // 3. Attendee signs up and has not RSVPed yet
    const attendee = agent();
    await signUp(attendee, "Peserta Bedah Buku");

    // Before RSVP: Chapter 2 is locked (HTTP 403)
    const lockedRes = await attendee.get(
      `/api/books/${bookSlug}/read?chapter=2&mode=full`,
    );
    expect(lockedRes.status).toBe(403);
    expect(lockedRes.body.error.code).toBe("FORBIDDEN_DIGITAL_ACCESS");

    // 4. Attendee RSVPs to the event -> status "going"
    const rsvpRes = await attendee
      .post(`/api/events/${eventSlug}/rsvp`)
      .set(originHeader)
      .send({});
    expect(rsvpRes.status).toBe(201);
    expect(rsvpRes.body.data.status).toBe("going");

    // 5. After RSVP "going": Chapter 2 is UNLOCKED (HTTP 200)
    const unlockedRes = await attendee.get(
      `/api/books/${bookSlug}/read?chapter=2&mode=full`,
    );
    expect(unlockedRes.status).toBe(200);
    expect(unlockedRes.body.data.currentChapter.chapterNumber).toBe(2);
    expect(unlockedRes.body.data.hasEventSampleAccess).toBe(true);

    // Chapter 3 is still locked (HTTP 403)
    const chap3Res = await attendee.get(
      `/api/books/${bookSlug}/read?chapter=3&mode=full`,
    );
    expect(chap3Res.status).toBe(403);
  });

  it("persists and updates event coHosts and rejects unsafe coHost avatar URLs", async () => {
    const host = agent();
    const hostEmail = await signUp(host, "Host CoHost Test");
    await setRole(hostEmail, "admin");

    const calRes = await host
      .post("/api/events/calendars")
      .set(originHeader)
      .send({
        name: "Kalender CoHost",
        slug: `kalender-cohost-${Date.now()}`,
      });
    const calId = calRes.body.data.id;

    // Unsafe javascript: avatarUrl must be rejected
    const badRes = await host
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calId,
        title: "Acara Avatar Tidak Aman",
        description: "Menguji validasi URL avatar co-host.",
        coverUrl: "https://example.com/banner-cohost.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/cohost",
        startsAt: new Date(Date.now() + 900000000).toISOString(),
        endsAt: new Date(Date.now() + 910000000).toISOString(),
        coHosts: [
          {
            name: "Bad CoHost",
            avatarUrl: "javascript:alert(1)",
            roleLabel: "Pembicara",
          },
        ],
      });
    expect([400, 422]).toContain(badRes.status);

    // Create with valid coHosts
    const createRes = await host
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calId,
        title: "Bedah Buku Lintas Komunitas",
        description: "Kolaborasi dua komunitas literasi Jakarta.",
        coverUrl: "https://example.com/banner-cohost.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/cohost-ok",
        startsAt: new Date(Date.now() + 900000000).toISOString(),
        endsAt: new Date(Date.now() + 910000000).toISOString(),
        coHosts: [
          {
            name: "Lingkar Baca Timur",
            avatarUrl: "/icon.svg",
            roleLabel: "Co-Host",
          },
        ],
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.coHosts).toEqual([
      {
        name: "Lingkar Baca Timur",
        avatarUrl: "/icon.svg",
        roleLabel: "Co-Host",
      },
    ]);

    const slug = createRes.body.data.slug;

    // Update coHosts via PATCH
    const patchRes = await host
      .patch(`/api/events/${slug}`)
      .set(originHeader)
      .send({
        coHosts: [
          {
            name: "Lingkar Baca Timur",
            avatarUrl: "/icon.svg",
            roleLabel: "Mitra Komunitas",
          },
          {
            name: "Raka Alpiansyah",
            roleLabel: "Moderator",
          },
        ],
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.coHosts).toHaveLength(2);
    expect(patchRes.body.data.coHosts[1]).toEqual({
      name: "Raka Alpiansyah",
      roleLabel: "Moderator",
    });
  });

  it("allows calendar owner to add/manage hosts (admin) and checkin_staff with strict RBAC", async () => {
    const owner = agent();
    await signUp(owner, "Pemilik Kalender");

    const coHostUser = agent();
    await signUp(coHostUser, "Rekan Host");
    const username = `cohost_${Date.now().toString(36)}`;
    await coHostUser
      .post("/api/membership/username")
      .set(originHeader)
      .send({ username });

    const staffUser = agent();
    const staffEmail = await signUp(staffUser, "Petugas Checkin");

    const outsider = agent();
    await signUp(outsider, "User Luar");

    const adminVerifier = agent();
    const adminVerifierEmail = await signUp(adminVerifier, "Kurator Platform");
    await setRole(adminVerifierEmail, "admin");

    const calSlug = `cal-team-${Date.now()}`;
    const calRes = await owner
      .post("/api/events/calendars")
      .set(originHeader)
      .send({
        name: "Komunitas Kolaboratif",
        slug: calSlug,
      });
    expect(calRes.status).toBe(201);
    const calId = calRes.body.data.id;

    await adminVerifier
      .patch(`/api/events/calendars/${calSlug}/verify`)
      .set(originHeader)
      .send({ status: "verified" });

    // Outsider cannot add calendar members
    const outsiderAdd = await outsider
      .post(`/api/events/calendars/${calSlug}/members`)
      .set(originHeader)
      .send({ identifier: staffEmail, role: "admin" });
    expect(outsiderAdd.status).toBe(403);

    // Owner invites coHostUser by @username as admin (Host Pengelola)
    const addAdminRes = await owner
      .post(`/api/events/calendars/${calSlug}/members`)
      .set(originHeader)
      .send({ identifier: `@${username}`, role: "admin" });
    expect(addAdminRes.status).toBe(201);
    expect(addAdminRes.body.data.role).toBe("admin");
    const coHostMemberId = addAdminRes.body.data.id;

    // Owner invites staffUser by email as checkin_staff
    const addStaffRes = await owner
      .post(`/api/events/calendars/${calSlug}/members`)
      .set(originHeader)
      .send({ identifier: staffEmail, role: "checkin_staff" });
    expect(addStaffRes.status).toBe(201);
    expect(addStaffRes.body.data.role).toBe("checkin_staff");

    // Admin cannot promote someone else to admin (owner only)
    const adminPromote = await coHostUser
      .patch(
        `/api/events/calendars/${calSlug}/members/${addStaffRes.body.data.id}`,
      )
      .set(originHeader)
      .send({ role: "admin" });
    expect(adminPromote.status).toBe(403);

    // Public members list omits email PII
    const membersRes = await outsider.get(
      `/api/events/calendars/${calSlug}/members`,
    );
    expect(membersRes.status).toBe(200);
    expect(membersRes.body.data).toHaveLength(3);
    for (const member of membersRes.body.data) {
      expect(member).not.toHaveProperty("email");
    }

    // Cannot remove the last owner
    const ownerMember = membersRes.body.data.find(
      (m: { role: string }) => m.role === "owner",
    );
    const delOwnerRes = await owner
      .delete(`/api/events/calendars/${calSlug}/members/${ownerMember.id}`)
      .set(originHeader)
      .send();
    expect(delOwnerRes.status).toBe(400);
    expect(delOwnerRes.body.error.code).toBe("LAST_OWNER_REQUIRED");

    // Newly added admin (coHostUser) can create & manage events in this calendar
    const coHostCalDetail = await coHostUser.get(
      `/api/events/calendars/${calSlug}`,
    );
    expect(coHostCalDetail.body.data.isManager).toBe(true);
    expect(coHostCalDetail.body.data.memberRole).toBe("admin");

    const evRes = await coHostUser
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calId,
        title: "Acara Dibuat oleh Co-Host Admin",
        description:
          "Memastikan rekan pengurus dapat membuat dan mengelola acara.",
        coverUrl: "https://example.com/banner-team.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/team-host",
        startsAt: new Date(Date.now() + 950000000).toISOString(),
        endsAt: new Date(Date.now() + 960000000).toISOString(),
      });
    expect(evRes.status).toBe(201);
    const eventSlug = evRes.body.data.slug;
    expect(evRes.body.data.canManage).toBe(true);

    // Outsider RSVPs
    const rsvpRes = await outsider
      .post(`/api/events/${eventSlug}/rsvp`)
      .set(originHeader)
      .send({});
    expect(rsvpRes.status).toBe(201);
    const checkinCode = rsvpRes.body.data.checkinCode;

    // checkin_staff can view attendees & check-in, but CANNOT edit event or view wallet
    const staffAttendees = await staffUser.get(
      `/api/events/${eventSlug}/attendees`,
    );
    expect(staffAttendees.status).toBe(200);
    expect(staffAttendees.body.data).toHaveLength(1);

    const staffCheckIn = await staffUser
      .post(`/api/events/${eventSlug}/check-in`)
      .set(originHeader)
      .send({ checkinCode });
    expect(staffCheckIn.status).toBe(200);
    expect(staffCheckIn.body.data.checkedInAt).toBeTruthy();

    const staffEdit = await staffUser
      .patch(`/api/events/${eventSlug}`)
      .set(originHeader)
      .send({ title: "Diubah Petugas" });
    expect(staffEdit.status).toBe(403);

    const staffWallet = await staffUser.get(
      `/api/events/calendars/${calSlug}/wallet`,
    );
    expect(staffWallet.status).toBe(403);

    // Owner removes coHostUser -> coHostUser loses manager access
    const removeRes = await owner
      .delete(`/api/events/calendars/${calSlug}/members/${coHostMemberId}`)
      .set(originHeader)
      .send();
    expect(removeRes.status).toBe(200);

    const afterRemoveDetail = await coHostUser.get(`/api/events/${eventSlug}`);
    expect(afterRemoveDetail.body.data.canManage).toBe(false);
  });

  it("rejects SQL wildcard enumeration (% / _) in addCalendarMember and rate limits excessive lookups", async () => {
    const owner = agent();
    await signUp(owner, "Pemilik Audit Wildcard");

    const lookalike = agent();
    await signUp(lookalike, "Pemilik Akun Lookalike");
    const suffix = Date.now().toString(36);
    const lookalikeUsername = `hostXalpha_${suffix}`;
    await lookalike
      .post("/api/membership/username")
      .set(originHeader)
      .send({ username: lookalikeUsername });

    const caseUser = agent();
    await signUp(caseUser, "Rekan Case Exact");
    const exactUsername = `host_case_${suffix}`;
    await caseUser
      .post("/api/membership/username")
      .set(originHeader)
      .send({ username: exactUsername });

    const adminVerifier = agent();
    const adminEmail = await signUp(adminVerifier, "Admin Verifier Wildcard");
    await setRole(adminEmail, "admin");

    const calSlug = `cal-wildcard-${suffix}`;
    const calRes = await owner
      .post("/api/events/calendars")
      .set(originHeader)
      .send({ name: "Komunitas Wildcard Guard", slug: calSlug });
    expect(calRes.status).toBe(201);

    await adminVerifier
      .patch(`/api/events/calendars/${calSlug}/verify`)
      .set(originHeader)
      .send({ status: "verified" });

    // SQL wildcard %%, %@%, and _ must never match arbitrary accounts
    for (const probe of ["%%", "%@%", `host_alpha_${suffix}`]) {
      const res = await owner
        .post(`/api/events/calendars/${calSlug}/members`)
        .set(originHeader)
        .send({ identifier: probe, role: "member" });
      expect(res.status, `Probe "${probe}" should return 404`).toBe(404);
      expect(res.body.error.code).toBe("USER_NOT_FOUND");
    }

    // Case-insensitive exact match works cleanly
    const exactRes = await owner
      .post(`/api/events/calendars/${calSlug}/members`)
      .set(originHeader)
      .send({ identifier: `@${exactUsername.toUpperCase()}`, role: "member" });
    expect(exactRes.status).toBe(201);

    // Rate limit per actor on >20 lookups/minute
    let rateLimitedStatus: number | undefined;
    let rateLimitedCode: string | undefined;
    for (let i = 0; i < 22; i++) {
      const res = await owner
        .post(`/api/events/calendars/${calSlug}/members`)
        .set(originHeader)
        .send({ identifier: `missing-member-${i}`, role: "member" });
      if (res.status === 429) {
        rateLimitedStatus = res.status;
        rateLimitedCode = res.body.error?.code;
        break;
      }
    }
    expect(rateLimitedStatus).toBe(429);
    expect(rateLimitedCode).toBe("CALENDAR_MEMBER_RATE_LIMIT");
  });

  it("normalizes canceled RSVP to null across list/detail and allows clean re-registration", async () => {
    const host = agent();
    const hostEmail = await signUp(host, "Host Cancel Audit");
    await setRole(hostEmail, "admin");

    const calSlug = `cal-cancel-${Date.now()}`;
    const calRes = await host
      .post("/api/events/calendars")
      .set(originHeader)
      .send({ name: "Komunitas Uji Batal", slug: calSlug });
    expect(calRes.status).toBe(201);

    const evRes = await host
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calRes.body.data.id,
        title: "Sesi Diskusi Pembatalan",
        description: "Menguji pembatalan RSVP tidak dianggap daftar tunggu.",
        coverUrl: "https://example.com/banner-cancel.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/cancel-audit",
        startsAt: new Date(Date.now() + 86400_000).toISOString(),
        endsAt: new Date(Date.now() + 90000_000).toISOString(),
      });
    expect(evRes.status).toBe(201);
    const slug = evRes.body.data.slug;

    const reader = agent();
    await signUp(reader, "Pembaca Uji Batal");

    const rsvpRes = await reader
      .post(`/api/events/${slug}/rsvp`)
      .set(originHeader)
      .send({});
    expect(rsvpRes.status).toBe(201);
    expect(rsvpRes.body.data.status).toBe("going");

    const cancelRes = await reader
      .delete(`/api/events/${slug}/rsvp`)
      .set(originHeader)
      .send();
    expect(cancelRes.status).toBe(200);

    const detailAfterCancel = await reader.get(`/api/events/${slug}`);
    expect(detailAfterCancel.status).toBe(200);
    expect(detailAfterCancel.body.data.userRsvpStatus).toBeNull();
    expect(detailAfterCancel.body.data.userRsvp).toBeNull();

    const listAfterCancel = await reader.get(
      `/api/events?calendarSlug=${calSlug}`,
    );
    expect(listAfterCancel.status).toBe(200);
    expect(listAfterCancel.body.data).toHaveLength(1);
    expect(listAfterCancel.body.data[0].userRsvpStatus).toBeNull();

    const reRsvpRes = await reader
      .post(`/api/events/${slug}/rsvp`)
      .set(originHeader)
      .send({});
    expect(reRsvpRes.status).toBe(201);
    expect(reRsvpRes.body.data.status).toBe("going");
  });

  it("supports q search, timeScope filtering on hosting/my_rsvps, and returns meta.total", async () => {
    const host = agent();
    const hostEmail = await signUp(host, "Host Filter Audit");
    await setRole(hostEmail, "admin");

    const calSlug = `cal-filter-${Date.now()}`;
    const calRes = await host
      .post("/api/events/calendars")
      .set(originHeader)
      .send({ name: "Komunitas Filter Uji", slug: calSlug });
    expect(calRes.status).toBe(201);
    const calId = calRes.body.data.id;

    // Create 1 past event and 2 upcoming events
    const pastEv = await host
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calId,
        title: "Arsip Diskusi Lampau",
        description: "Acara yang sudah lewat untuk uji timeScope.",
        coverUrl: "https://example.com/past.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/past-ev",
        startsAt: new Date(Date.now() - 172800_000).toISOString(),
        endsAt: new Date(Date.now() - 169200_000).toISOString(),
      });
    expect(pastEv.status).toBe(201);

    const upEv1 = await host
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calId,
        title: "Bedah Novel Nusantara",
        description: "Acara mendatang pertama dengan kata kunci unik.",
        coverUrl: "https://example.com/up1.jpg",
        format: "offline",
        venueName: "Kedai Aksara",
        venueAddress: "Jl. Menteng No. 5",
        city: "Jakarta Pusat",
        startsAt: new Date(Date.now() + 86400_000).toISOString(),
        endsAt: new Date(Date.now() + 90000_000).toISOString(),
      });
    expect(upEv1.status).toBe(201);

    const upEv2 = await host
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calId,
        title: "Silent Reading Minggu Pagi",
        description: "Acara mendatang kedua di Bandung.",
        coverUrl: "https://example.com/up2.jpg",
        format: "offline",
        venueName: "Taman Balai Kota",
        venueAddress: "Jl. Wastukencana",
        city: "Bandung",
        startsAt: new Date(Date.now() + 172800_000).toISOString(),
        endsAt: new Date(Date.now() + 176400_000).toISOString(),
      });
    expect(upEv2.status).toBe(201);

    const searchRes = await host.get(
      `/api/events?calendarSlug=${calSlug}&q=Nusantara`,
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.meta.total).toBe(1);
    expect(searchRes.body.meta.hasMore).toBe(false);
    expect(searchRes.body.data[0].title).toBe("Bedah Novel Nusantara");

    const pagedRes = await host.get(
      `/api/events?calendarSlug=${calSlug}&limit=1&offset=0`,
    );
    expect(pagedRes.status).toBe(200);
    expect(pagedRes.body.meta.total).toBe(2);
    expect(pagedRes.body.meta.hasMore).toBe(true);
    expect(pagedRes.body.data).toHaveLength(1);

    const hostingUpcoming = await host.get(
      `/api/events?calendarSlug=${calSlug}&filter=hosting&timeScope=upcoming`,
    );
    expect(hostingUpcoming.status).toBe(200);
    expect(hostingUpcoming.body.meta.total).toBe(2);

    const hostingPast = await host.get(
      `/api/events?calendarSlug=${calSlug}&filter=hosting&timeScope=past`,
    );
    expect(hostingPast.status).toBe(200);
    expect(hostingPast.body.meta.total).toBe(1);
    expect(hostingPast.body.data[0].title).toBe("Arsip Diskusi Lampau");

    // RSVP reader to both past and up1 to test my_rsvps timeScope
    const reader = agent();
    await signUp(reader, "Peserta TimeScope");
    await reader
      .post(`/api/events/${pastEv.body.data.slug}/rsvp`)
      .set(originHeader)
      .send({});
    await reader
      .post(`/api/events/${upEv1.body.data.slug}/rsvp`)
      .set(originHeader)
      .send({});

    const rsvpUpcoming = await reader.get(
      `/api/events?calendarSlug=${calSlug}&filter=my_rsvps&timeScope=upcoming`,
    );
    expect(rsvpUpcoming.status).toBe(200);
    expect(rsvpUpcoming.body.meta.total).toBe(1);
    expect(rsvpUpcoming.body.data[0].slug).toBe(upEv1.body.data.slug);

    const rsvpPast = await reader.get(
      `/api/events?calendarSlug=${calSlug}&filter=my_rsvps&timeScope=past`,
    );
    expect(rsvpPast.status).toBe(200);
    expect(rsvpPast.body.meta.total).toBe(1);
    expect(rsvpPast.body.data[0].slug).toBe(pastEv.body.data.slug);
  });

  it("updates all editable fields via PATCH /api/events/:slug, cleans stale fields on format switch, clears capacity, and validates schedule", async () => {
    const host = agent();
    const hostEmail = await signUp(host, "Host Update Audit");
    await setRole(hostEmail, "admin");

    const calSlug = `cal-update-${Date.now()}`;
    const calRes = await host
      .post("/api/events/calendars")
      .set(originHeader)
      .send({ name: "Komunitas Update Uji", slug: calSlug });
    expect(calRes.status).toBe(201);

    const startsAt = new Date(Date.now() + 86400_000).toISOString();
    const endsAt = new Date(Date.now() + 90000_000).toISOString();

    const evRes = await host.post("/api/events").set(originHeader).send({
      calendarId: calRes.body.data.id,
      title: "Acara Offline Awal",
      description: "Deskripsi acara awal yang cukup panjang.",
      coverUrl: "https://example.com/update.jpg",
      format: "offline",
      eventType: "book_club",
      categoryTag: "Fiksi",
      visibility: "public",
      venueName: "Perpustakaan Kota",
      venueAddress: "Jl. Merdeka 10",
      city: "Jakarta",
      capacity: 25,
      startsAt,
      endsAt,
    });
    expect(evRes.status).toBe(201);
    const slug = evRes.body.data.slug;

    // Invalid schedule (endsAt <= startsAt) returns 400 or 422
    const badSchedule = await host
      .patch(`/api/events/${slug}`)
      .set(originHeader)
      .send({
        startsAt,
        endsAt: new Date(Date.now() + 80000_000).toISOString(),
      });
    expect([400, 422]).toContain(badSchedule.status);

    // Update eventType, categoryTag, visibility, clear capacity: null, switch offline -> online
    const toOnline = await host
      .patch(`/api/events/${slug}`)
      .set(originHeader)
      .send({
        eventType: "writing_session",
        categoryTag: "Esai",
        visibility: "private_link",
        capacity: null,
        format: "online",
        onlineMeetingUrl: "https://zoom.us/j/123456789",
      });
    expect(toOnline.status).toBe(200);
    expect(toOnline.body.data.eventType).toBe("writing_session");
    expect(toOnline.body.data.categoryTag).toBe("Esai");
    expect(toOnline.body.data.visibility).toBe("private_link");
    expect(toOnline.body.data.capacity).toBeNull();
    expect(toOnline.body.data.format).toBe("online");
    expect(toOnline.body.data.venueName).toBeNull();
    expect(toOnline.body.data.venueAddress).toBeNull();
    expect(toOnline.body.data.city).toBeNull();
    expect(toOnline.body.data.onlineMeetingUrl).toBe(
      "https://zoom.us/j/123456789",
    );

    // Switch online -> offline clears stale onlineMeetingUrl and persists coHosts containing userId
    const toOffline = await host
      .patch(`/api/events/${slug}`)
      .set(originHeader)
      .send({
        format: "offline",
        venueName: "Studio Aksara",
        venueAddress: "Jl. Kemang Selatan 12",
        hideAddressUntilApproved: true,
        coHosts: [
          {
            userId: "usr-seed-1",
            name: "Mitra Komunitas",
            roleLabel: "Moderator",
          },
        ],
      });
    expect(toOffline.status).toBe(200);
    expect(toOffline.body.data.format).toBe("offline");
    expect(toOffline.body.data.onlineMeetingUrl).toBeNull();
    expect(toOffline.body.data.venueName).toBe("Studio Aksara");
    expect(toOffline.body.data.hideAddressUntilApproved).toBe(true);
    expect(toOffline.body.data.coHosts).toEqual([
      {
        userId: "usr-seed-1",
        name: "Mitra Komunitas",
        roleLabel: "Moderator",
      },
    ]);
  });

  it("enforces RSVP state rules on check-in and approval", async () => {
    const host = agent();
    const hostEmail = await signUp(host, "Host Checkin Audit");
    await setRole(hostEmail, "admin");

    const calSlug = `cal-checkin-${Date.now()}`;
    const calRes = await host
      .post("/api/events/calendars")
      .set(originHeader)
      .send({ name: "Komunitas Checkin Uji", slug: calSlug });
    expect(calRes.status).toBe(201);

    const evRes = await host
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calRes.body.data.id,
        title: "Klub Seleksi Ketat",
        description: "Acara dengan persetujuan host sebelum check-in.",
        coverUrl: "https://example.com/checkin.jpg",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/strict-checkin",
        requiresApproval: true,
        startsAt: new Date(Date.now() + 86400_000).toISOString(),
        endsAt: new Date(Date.now() + 90000_000).toISOString(),
      });
    expect(evRes.status).toBe(201);
    const slug = evRes.body.data.slug;

    const pendingUser = agent();
    await signUp(pendingUser, "Peserta Pending");
    const rsvp1 = await pendingUser
      .post(`/api/events/${slug}/rsvp`)
      .set(originHeader)
      .send({});
    expect(rsvp1.status).toBe(201);
    expect(rsvp1.body.data.status).toBe("pending_approval");

    // Cannot check in while still pending_approval
    const badCheckin = await host
      .post(`/api/events/${slug}/check-in`)
      .set(originHeader)
      .send({ checkinCode: rsvp1.body.data.checkinCode.toLowerCase() });
    expect(badCheckin.status).toBe(409);
    expect(badCheckin.body.error.code).toBe("RSVP_NOT_CONFIRMED");

    // Approve, then lowercase check-in succeeds
    const approveRes = await host
      .post(`/api/events/${slug}/rsvp/${rsvp1.body.data.id}/approve`)
      .set(originHeader)
      .send();
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe("going");

    const goodCheckin = await host
      .post(`/api/events/${slug}/check-in`)
      .set(originHeader)
      .send({ checkinCode: rsvp1.body.data.checkinCode.toLowerCase() });
    expect(goodCheckin.status).toBe(200);
    expect(goodCheckin.body.data.checkedInAt).toBeTruthy();

    // Canceled RSVP cannot be approved or checked in
    const cancelingUser = agent();
    await signUp(cancelingUser, "Peserta Batal");
    const rsvp2 = await cancelingUser
      .post(`/api/events/${slug}/rsvp`)
      .set(originHeader)
      .send({});
    await cancelingUser
      .delete(`/api/events/${slug}/rsvp`)
      .set(originHeader)
      .send();

    const approveCanceled = await host
      .post(`/api/events/${slug}/rsvp/${rsvp2.body.data.id}/approve`)
      .set(originHeader)
      .send();
    expect(approveCanceled.status).toBe(409);
    expect(approveCanceled.body.error.code).toBe("RSVP_CANCELED");

    const checkinCanceled = await host
      .post(`/api/events/${slug}/check-in`)
      .set(originHeader)
      .send({ checkinCode: rsvp2.body.data.checkinCode });
    expect(checkinCanceled.status).toBe(409);
    expect(checkinCanceled.body.error.code).toBe("RSVP_NOT_CONFIRMED");
  });

  it("blocks unverified calendars from upgrading private_link to public via PATCH and returns 404 for unknown bookId", async () => {
    const owner = agent();
    await signUp(owner, "Pemilik Kalender Pending");

    const calSlug = `cal-pending-patch-${Date.now()}`;
    const calRes = await owner
      .post("/api/events/calendars")
      .set(originHeader)
      .send({ name: "Komunitas Belum Verifikasi", slug: calSlug });
    expect(calRes.status).toBe(201);
    expect(calRes.body.data.verificationStatus).toBe("pending");

    const evRes = await owner
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calRes.body.data.id,
        title: "Diskusi Privat Awal",
        description: "Acara privat untuk uji proteksi verifikasi kalender.",
        coverUrl: "https://example.com/private.jpg",
        visibility: "private_link",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/private-only",
        startsAt: new Date(Date.now() + 86400_000).toISOString(),
        endsAt: new Date(Date.now() + 90000_000).toISOString(),
      });
    expect(evRes.status).toBe(201);
    const slug = evRes.body.data.slug;

    const upgradeRes = await owner
      .patch(`/api/events/${slug}`)
      .set(originHeader)
      .send({ visibility: "public" });
    expect(upgradeRes.status).toBe(403);
    expect(upgradeRes.body.error.code).toBe("CALENDAR_NOT_VERIFIED");

    const badBookRes = await owner
      .patch(`/api/events/${slug}`)
      .set(originHeader)
      .send({ bookId: "00000000-0000-4000-8000-000000000099" });
    expect(badBookRes.status).toBe(404);
    expect(badBookRes.body.error.code).toBe("BOOK_NOT_FOUND");
  });

  it("prevents ?q= search oracle from leaking hidden venueName to anonymous or unapproved users", async () => {
    const host = agent();
    const hostEmail = await signUp(host, "Host Oracle Guard");
    await setRole(hostEmail, "admin");

    const calSlug = `cal-oracle-${Date.now()}`;
    const calRes = await host
      .post("/api/events/calendars")
      .set(originHeader)
      .send({ name: "Komunitas Rahasia", slug: calSlug });
    expect(calRes.status).toBe(201);

    const secretVenue = `StudioRahasiaUnik${Date.now()}`;
    const evRes = await host
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calRes.body.data.id,
        title: "Diskusi Sastra Tertutup",
        description:
          "Acara tatap muka dengan alamat disembunyikan sebelum disetujui.",
        coverUrl: "https://example.com/hidden-venue.jpg",
        visibility: "public",
        format: "offline",
        venueName: secretVenue,
        venueAddress: "Jl. Rahasia No. 88",
        district: "Kemang",
        city: "Jakarta Selatan",
        hideAddressUntilApproved: true,
        requiresApproval: true,
        startsAt: new Date(Date.now() + 86400_000).toISOString(),
        endsAt: new Date(Date.now() + 90000_000).toISOString(),
      });
    expect(evRes.status).toBe(201);
    const slug = evRes.body.data.slug;

    // Anonymous search by hidden venueName must return 0 matches
    const anonSearch = await agent().get(
      `/api/events?calendarSlug=${calSlug}&q=${encodeURIComponent(secretVenue)}`,
    );
    expect(anonSearch.status).toBe(200);
    expect(anonSearch.body.data).toHaveLength(0);

    // Pending (unapproved) attendee search must also return 0 matches
    const reader = agent();
    await signUp(reader, "Pembaca Pending Oracle");
    const rsvpRes = await reader
      .post(`/api/events/${slug}/rsvp`)
      .set(originHeader)
      .send({});
    expect(rsvpRes.status).toBe(201);
    expect(rsvpRes.body.data.status).toBe("pending_approval");

    const pendingSearch = await reader.get(
      `/api/events?calendarSlug=${calSlug}&q=${encodeURIComponent(secretVenue)}`,
    );
    expect(pendingSearch.status).toBe(200);
    expect(pendingSearch.body.data).toHaveLength(0);

    // Once approved (going), reader can find it by venueName
    const approveRes = await host
      .post(`/api/events/${slug}/rsvp/${rsvpRes.body.data.id}/approve`)
      .set(originHeader)
      .send();
    expect(approveRes.status).toBe(200);

    const approvedSearch = await reader.get(
      `/api/events?calendarSlug=${calSlug}&q=${encodeURIComponent(secretVenue)}`,
    );
    expect(approvedSearch.status).toBe(200);
    expect(approvedSearch.body.data).toHaveLength(1);
    expect(approvedSearch.body.data[0].slug).toBe(slug);
  });

  it("searches collaborators across users, authors, communities, and publishers and supports custom event types", async () => {
    const host = agent();
    const hostEmail = await signUp(host, "Host Kolaborasi Sastra");
    await setRole(hostEmail, "admin");
    const targetUser = agent();
    await signUp(targetUser, "Rina Novelist");
    const targetProfileRes = await targetUser.get("/api/social/me");
    const handle = targetProfileRes.body?.data?.username;
    const calRes = await host
      .post("/api/events/calendars")
      .set(originHeader)
      .send({
        name: "Komunitas Puitika Nusantara",
        slug: `puitika-nusantara-${Date.now()}`,
        type: "community",
        description: "Komunitas sastra dan penerjemahan.",
      });
    expect(calRes.status).toBe(201);
    const calId = calRes.body.data.id;

    // Unauthenticated search returns 401
    const unauthSearch = await agent().get(
      "/api/events/collaborators/search?q=Rina",
    );
    expect(unauthSearch.status).toBe(401);

    // Search by display name matches user and community
    const searchByName = await host.get(
      "/api/events/collaborators/search?q=Rina%20Novelist",
    );
    expect(searchByName.status).toBe(200);
    expect(
      searchByName.body.data.some(
        (item: { name: string; kind: string }) =>
          item.name === "Rina Novelist" && item.kind === "user",
      ),
    ).toBe(true);

    // Search by @username handle
    expect(handle).toBeTruthy();
    if (handle) {
      const searchByHandle = await host.get(
        `/api/events/collaborators/search?q=@${encodeURIComponent(handle)}`,
      );
      expect(searchByHandle.status).toBe(200);
      expect(
        searchByHandle.body.data.some(
          (item: { handle: string | null }) => item.handle === handle,
        ),
      ).toBe(true);
    }

    const searchCommunity = await host.get(
      "/api/events/collaborators/search?q=Puitika",
    );
    expect(searchCommunity.status).toBe(200);
    expect(
      searchCommunity.body.data.some(
        (item: { name: string; kind: string }) =>
          item.name === "Komunitas Puitika Nusantara" &&
          item.kind === "community",
      ),
    ).toBe(true);

    // Custom eventType persists on create & detail
    const customEventRes = await host
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId: calId,
        title: "Malam Bincang Penerjemah Sastra",
        description: "Acara diskusi penerjemahan novel lintas bahasa.",
        coverUrl: "https://example.com/banner.jpg",
        themePreset: "minimal",
        visibility: "public",
        eventType: "Bincang Penerjemah",
        format: "online",
        onlineMeetingUrl: "https://meet.google.com/abc-defg-hij",
        startsAt: new Date(Date.now() + 86400_000).toISOString(),
        endsAt: new Date(Date.now() + 90000_000).toISOString(),
      });
    expect(customEventRes.status).toBe(201);
    expect(customEventRes.body.data.eventType).toBe("Bincang Penerjemah");
  });

  it("enforces custom registration questions on RSVP and exposes answers only to host/staff", async () => {
    const host = agent();
    const hostEmail = await signUp(host, "Host Formulir");
    await setRole(hostEmail, "admin");

    const calRes = await host
      .post("/api/events/calendars")
      .set(originHeader)
      .send({
        name: "Lingkar Diskusi Tertutup",
        slug: `lingkar-tertutup-${Date.now()}`,
        type: "community",
        description: "Komunitas dengan seleksi peserta.",
      });
    const calendarId = calRes.body.data.id;

    const questions = [
      {
        id: "q_phone",
        type: "phone",
        label: "Nomor HP / WhatsApp",
        placeholder: "+62 812 3456 7890",
        required: true,
      },
      {
        id: "q_role",
        type: "select",
        label: "Latar belakangmu",
        required: true,
        options: ["Pembaca", "Penulis", "Mahasiswa"],
      },
      {
        id: "q_tracks",
        type: "multi_select",
        label: "Topik yang diminati",
        required: true,
        options: ["Filsafat", "Sastra", "Sejarah"],
      },
      {
        id: "q_link",
        type: "url",
        label: "Tautan profil atau portofolio",
        required: false,
      },
      {
        id: "q_consent",
        type: "checkbox",
        label: "Saya bersedia mematuhi ketentuan acara.",
        required: true,
      },
    ];

    const createRes = await host
      .post("/api/events")
      .set(originHeader)
      .send({
        calendarId,
        title: "Sesi Diskusi Terbatas",
        description: "Diskusi mendalam dengan seleksi pendaftaran peserta.",
        coverUrl: "https://example.com/banner.jpg",
        themePreset: "minimal",
        visibility: "public",
        eventType: "book_club",
        format: "offline",
        venueName: "Ruang Baca Cikini",
        venueAddress: "Jl. Cikini Raya No. 12",
        startsAt: new Date(Date.now() + 86400_000).toISOString(),
        endsAt: new Date(Date.now() + 90000_000).toISOString(),
        requiresApproval: true,
        registrationQuestions: questions,
      });

    expect(createRes.status).toBe(201);
    const eventSlug = createRes.body.data.slug as string;
    expect(createRes.body.data.registrationQuestions).toHaveLength(5);

    const attendee = agent();
    await signUp(attendee, "Calon Peserta");

    // Empty RSVP must fail when required questions exist
    const emptyRsvp = await attendee
      .post(`/api/events/${eventSlug}/rsvp`)
      .set(originHeader)
      .send({});
    expect(emptyRsvp.status).toBe(400);
    expect(emptyRsvp.body.error.code).toBe("REGISTRATION_FIELD_REQUIRED");

    // Invalid option / URL must fail
    const badRsvp = await attendee
      .post(`/api/events/${eventSlug}/rsvp`)
      .set(originHeader)
      .send({
        answers: [
          { questionId: "q_phone", value: "abc" },
          { questionId: "q_role", value: "Pembaca" },
          { questionId: "q_tracks", value: ["Filsafat"] },
          { questionId: "q_consent", value: true },
        ],
      });
    expect(badRsvp.status).toBe(400);
    expect(badRsvp.body.error.code).toBe("INVALID_REGISTRATION_ANSWER");

    // Unchecked required consent must fail
    const noConsentRsvp = await attendee
      .post(`/api/events/${eventSlug}/rsvp`)
      .set(originHeader)
      .send({
        answers: [
          { questionId: "q_phone", value: "+62 812 1111 2222" },
          { questionId: "q_role", value: "Penulis" },
          { questionId: "q_tracks", value: ["Sastra", "Sejarah"] },
          { questionId: "q_consent", value: false },
        ],
      });
    expect(noConsentRsvp.status).toBe(400);
    expect(noConsentRsvp.body.error.code).toBe("REGISTRATION_FIELD_REQUIRED");

    // Valid answers succeed with pending_approval
    const validRsvp = await attendee
      .post(`/api/events/${eventSlug}/rsvp`)
      .set(originHeader)
      .send({
        answers: [
          { questionId: "q_phone", value: "+62 812 1111 2222" },
          { questionId: "q_role", value: "Penulis" },
          { questionId: "q_tracks", value: ["Sastra", "Sejarah"] },
          { questionId: "q_link", value: "https://example.com/penulis" },
          { questionId: "q_consent", value: true },
        ],
      });
    expect(validRsvp.status).toBe(201);
    expect(validRsvp.body.data.status).toBe("pending_approval");
    expect(validRsvp.body.data.registrationAnswers).toHaveLength(5);

    // Host sees answers in attendees list
    const attendeesRes = await host.get(`/api/events/${eventSlug}/attendees`);
    expect(attendeesRes.status).toBe(200);
    expect(attendeesRes.body.data[0].registrationAnswers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          questionId: "q_phone",
          value: "+62 812 1111 2222",
        }),
        expect.objectContaining({
          questionId: "q_tracks",
          value: ["Sastra", "Sejarah"],
        }),
      ]),
    );

    // Non-host attendee cannot view attendees list
    const forbiddenRes = await attendee.get(
      `/api/events/${eventSlug}/attendees`,
    );
    expect(forbiddenRes.status).toBe(403);

    // Approval preserves answers
    const approveRes = await host
      .post(`/api/events/${eventSlug}/rsvp/${validRsvp.body.data.id}/approve`)
      .set(originHeader);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe("going");
    expect(approveRes.body.data.registrationAnswers).toHaveLength(5);
  });
});
