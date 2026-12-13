import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements } from "better-auth/plugins/admin/access";

// Shared by the API (authoritative checks) and the web app (UI-only checks).
// Keep this file free of secrets and server-only imports.
export const statement = {
  ...defaultStatements,
  books: ["manage-any"],
  stores: ["manage-any"],
  events: ["read", "manage-any"],
  spots: ["read", "manage-any"],
  dashboard: ["read"],
  users: [
    "read",
    "ban",
    "revoke-session",
    "grant-membership",
    "verify-email",
    "change-email",
    "send-password-reset",
  ],
  catalog: ["read", "manage", "takedown"],
  partners: [
    "read",
    "verify-publisher-author",
    "verify-community",
    "manage-community-members",
  ],
  economics: ["read", "manage-fees", "manage-affiliates"],
  finance: [
    "read-orders",
    "read-summary",
    "reconcile",
    "settle-royalty",
    "disburse-payout",
    "verify-bank",
    "manage",
  ],
  moderation: ["read", "manage"],
  drm: ["read", "trace", "manage"],
  team: ["read", "manage"],
  audit: ["read"],
} as const;

export const ac = createAccessControl(statement);

const fullAdminPermissions = {
  ...adminAc.statements,
  books: ["manage-any"],
  stores: ["manage-any"],
  events: ["read", "manage-any"],
  spots: ["read", "manage-any"],
  dashboard: ["read"],
  users: [
    "read",
    "ban",
    "revoke-session",
    "grant-membership",
    "verify-email",
    "change-email",
    "send-password-reset",
  ],
  catalog: ["read", "manage", "takedown"],
  partners: [
    "read",
    "verify-publisher-author",
    "verify-community",
    "manage-community-members",
  ],
  economics: ["read", "manage-fees", "manage-affiliates"],
  finance: [
    "read-orders",
    "read-summary",
    "reconcile",
    "settle-royalty",
    "disburse-payout",
    "verify-bank",
    "manage",
  ],
  moderation: ["read", "manage"],
  drm: ["read", "trace", "manage"],
  team: ["read", "manage"],
  audit: ["read"],
} as const;

// A role is a subset of the statement. Keep `user` deliberately empty: the
// signed-in default should be able to do nothing beyond its own records.
export const roles = {
  user: ac.newRole({
    books: [],
    stores: [],
    events: [],
    spots: [],
    dashboard: [],
    users: [],
    catalog: [],
    partners: [],
    economics: [],
    finance: [],
    moderation: [],
    drm: [],
    team: [],
    audit: [],
  }),
  // Legacy full-access alias kept for backward compatibility with existing accounts & tests.
  admin: ac.newRole(fullAdminPermissions),
  super_admin: ac.newRole(fullAdminPermissions),
  finance_ops: ac.newRole({
    dashboard: ["read"],
    users: ["read", "grant-membership"],
    economics: ["read", "manage-affiliates"],
    finance: [
      "read-orders",
      "read-summary",
      "reconcile",
      "settle-royalty",
      "disburse-payout",
      "verify-bank",
      "manage",
    ],
    audit: ["read"],
  }),
  editorial_lead: ac.newRole({
    dashboard: ["read"],
    users: ["read"],
    books: ["manage-any"],
    catalog: ["read", "manage"],
    partners: ["read", "verify-publisher-author"],
    economics: ["read", "manage-affiliates"],
    moderation: ["read", "manage"],
  }),
  community_curator: ac.newRole({
    dashboard: ["read"],
    users: ["read"],
    partners: ["read", "verify-community", "manage-community-members"],
    events: ["read", "manage-any"],
    spots: ["read", "manage-any"],
  }),
  trust_safety: ac.newRole({
    dashboard: ["read"],
    users: [
      "read",
      "ban",
      "revoke-session",
      "verify-email",
      "send-password-reset",
    ],
    catalog: ["read", "takedown"],
    partners: ["read", "verify-community"],
    events: ["read", "manage-any"],
    spots: ["read", "manage-any"],
    moderation: ["read", "manage"],
    drm: ["read", "trace", "manage"],
    audit: ["read"],
  }),
  support_viewer: ac.newRole({
    dashboard: ["read"],
    users: ["read"],
    catalog: ["read"],
    partners: ["read"],
    economics: ["read"],
    finance: ["read-orders", "reconcile"],
    events: ["read"],
    drm: ["read"],
  }),
} as const;

export type AppRole = keyof typeof roles;
export type StaffRole = Exclude<AppRole, "user">;

export const STAFF_ROLE_METADATA: ReadonlyArray<{
  role: Exclude<StaffRole, "admin">;
  label: string;
  summary: string;
  capabilities: readonly string[];
}> = [
  {
    role: "super_admin",
    label: "Super Admin",
    summary:
      "Akses penuh seluruh 12 modul, pengaturan tarif platform, manajemen tim internal, dan log audit penuh.",
    capabilities: [
      "Kelola peran tim & baca seluruh log audit",
      "Ubah tarif ekonomi platform, transaksi, escrow & pencairan dana",
      "Katalog, takedown, mitra 3-pilar, acara & sudut baca",
      "Moderasi konten & keamanan DRM",
    ],
  },
  {
    role: "finance_ops",
    label: "Finance Ops",
    summary:
      "Mengelola transaksi masuk, escrow, royalti, pencairan dana mitra, kampanye afiliasi, dan Nakama komplementer.",
    capabilities: [
      "Dashboard & ringkasan keuangan bersih",
      "Baca tarif ekonomi & kelola kampanye afiliasi",
      "Rekonsiliasi Midtrans, refund, escrow, royalti & pencairan dana",
      "Pemberian Nakama komplementer & baca log audit (tanpa log tim)",
    ],
  },
  {
    role: "editorial_lead",
    label: "Editorial Lead",
    summary:
      "Kurasi katalog buku digital, Buletin Mingguan, mitra penerbit/penulis, afiliasi, dan moderasi konten.",
    capabilities: [
      "Kelola katalog buku digital & Buletin Mingguan (tanpa takedown)",
      "Verifikasi Penerbit Mitra & Penulis Resmi",
      "Baca tarif ekonomi & kelola kampanye afiliasi",
      "Moderasi ulasan, komentar & catatan pembaca",
    ],
  },
  {
    role: "community_curator",
    label: "Community Curator",
    summary:
      "Kurasi Komunitas Literasi, anggota pengurus komunitas, Agenda Acara, dan Peta Sudut Baca global.",
    capabilities: [
      "Verifikasi komunitas literasi & kelola anggota komunitas",
      "Kurasi agenda & tindak lanjut laporan acara",
      "Kurasi & perbaikan pin Peta Sudut Baca",
    ],
  },
  {
    role: "trust_safety",
    label: "Trust & Safety",
    summary:
      "Penanganan pelanggaran akun, takedown buku, moderasi acara/sudut baca/konten, dan forensik DRM.",
    capabilities: [
      "Ban/unban akun, cabut sesi, verifikasi email & reset sandi",
      "Takedown buku & verifikasi/penangguhan status komunitas",
      "Moderasi konten, laporan acara & sudut baca",
      "Forensik watermark DRM, pembekuan & banding",
      "Baca log audit sistem (tanpa log tim)",
    ],
  },
  {
    role: "support_viewer",
    label: "Support Viewer",
    summary:
      "Akses baca lintas divisi untuk dukungan pelanggan plus rekonsiliasi status pesanan tanpa mutasi sensitif.",
    capabilities: [
      "Baca dashboard operasional (non-keuangan)",
      "Baca pengguna, katalog, mitra, tarif ekonomi & keamanan DRM",
      "Baca daftar pesanan, rekonsiliasi status Midtrans & agenda acara",
    ],
  },
];

// Roles live in the `user.role` column as a string. Better Auth reads a
// comma-separated list, so "admin,support" grants the union of both.
export const DEFAULT_ROLE = "user" satisfies AppRole;

// SECURITY GUARDRAIL: Better Auth's built-in admin() plugin endpoints
// (/api/auth/admin/set-role, etc.) MUST stay restricted strictly to
// "admin" and "super_admin". Never add scoped staff roles here.
export const ADMIN_ROLES = ["admin", "super_admin"] satisfies AppRole[];

export const INTERNAL_STAFF_ROLES = [
  "admin",
  "super_admin",
  "finance_ops",
  "editorial_lead",
  "community_curator",
  "trust_safety",
  "support_viewer",
] as const satisfies readonly StaffRole[];

// The shape accepted by permission checks, e.g. { books: ["manage-any"] }.
export type Permissions = Partial<{
  [Resource in keyof typeof statement]: (typeof statement)[Resource][number][];
}>;

export const SLA_QUEUE_PERMISSIONS: Readonly<Record<string, Permissions>> = {
  publishers: { partners: ["verify-publisher-author"] },
  authors: { partners: ["verify-publisher-author"] },
  calendars: { partners: ["verify-community"] },
  spots: { spots: ["manage-any"] },
  event_reports: { events: ["manage-any"] },
  content_reports: { moderation: ["manage"] },
  drm_appeals: { drm: ["manage"] },
  payout_banks: { finance: ["verify-bank"] },
  payout_disbursements: { finance: ["disburse-payout"] },
};

export function parseUserRoles(role: string | null | undefined): string[] {
  return (role || DEFAULT_ROLE)
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
}

export function isSuperAdminRole(role: string | null | undefined): boolean {
  const names = parseUserRoles(role);
  return names.includes("admin") || names.includes("super_admin");
}

export function hasStaffAccess(role: string | null | undefined): boolean {
  return parseUserRoles(role).some(
    (name) => name !== DEFAULT_ROLE && Object.hasOwn(roles, name),
  );
}

export function formatStaffRolesSummary(
  role: string | null | undefined,
): string {
  const names = parseUserRoles(role).filter((name) => name !== DEFAULT_ROLE);
  if (names.length === 0) return "Pembaca";
  return names
    .map((name) => {
      if (name === "admin") return "Super Admin";
      const meta = STAFF_ROLE_METADATA.find((item) => item.role === name);
      return meta?.label ?? name;
    })
    .join(", ");
}

// Local check against the declared roles, for hiding UI and for page guards in
// the web app. Evaluates each (resource, action) pair across the union of all
// valid roles held by the user so multi-role staff accounts compose accurately.
export function roleHasPermission(
  role: string | null | undefined,
  permissions: Permissions,
): boolean {
  const validNames = parseUserRoles(role).filter((name): name is AppRole =>
    Object.hasOwn(roles, name),
  );
  if (validNames.length === 0) return false;
  const entries = Object.entries(permissions) as Array<
    [keyof typeof statement, readonly string[] | undefined]
  >;
  return entries.every(([resource, actions]) => {
    if (!actions || actions.length === 0) return true;
    return actions.every((action) =>
      validNames.some(
        (name) =>
          roles[name].authorize({ [resource]: [action] } as Permissions)
            .success,
      ),
    );
  });
}

// Fail-closed SLA queue visibility check shared by the API, Shell, and Dashboard.
export function canViewSlaQueueKey(
  role: string | null | undefined,
  queueKey: string,
): boolean {
  if (!role) return false;
  const required = SLA_QUEUE_PERMISSIONS[queueKey];
  if (!required) return false;
  return roleHasPermission(role, required);
}
