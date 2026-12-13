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
  partners: ["read", "verify-publisher-author", "verify-community"],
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
  partners: ["read", "verify-publisher-author", "verify-community"],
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
    catalog: ["read", "manage", "takedown"],
    partners: ["read", "verify-publisher-author"],
    economics: ["read", "manage-affiliates"],
    moderation: ["read", "manage"],
  }),
  community_curator: ac.newRole({
    dashboard: ["read"],
    users: ["read"],
    partners: ["read", "verify-community"],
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
      "Akses penuh seluruh 12 modul, manajemen tim internal, dan log audit.",
    capabilities: [
      "Kelola peran tim & audit",
      "Ekonomi, transaksi, escrow & WD",
      "Katalog, mitra 3-pilar, acara & sudut baca",
      "Moderasi konten & keamanan DRM",
    ],
  },
  {
    role: "finance_ops",
    label: "Finance Ops",
    summary:
      "Mengelola konfigurasi ekonomi, transaksi masuk, escrow, royalti & pencairan WD.",
    capabilities: [
      "Dashboard & ringkasan keuangan bersih",
      "Pengaturan tarif ekonomi & afiliasi",
      "Rekonsiliasi Midtrans, refund & WD",
      "Baca log audit sistem",
    ],
  },
  {
    role: "editorial_lead",
    label: "Editorial Lead",
    summary:
      "Kurasi katalog buku digital, Buletin Mingguan, mitra penerbit/penulis & moderasi.",
    capabilities: [
      "Katalog buku digital & Buletin Mingguan",
      "Verifikasi Penerbit Mitra & Penulis Resmi",
      "Moderasi ulasan, komentar & catatan",
    ],
  },
  {
    role: "community_curator",
    label: "Community Curator",
    summary:
      "Kurasi Komunitas Literasi, Agenda Acara, dan Peta Sudut Baca global.",
    capabilities: [
      "Verifikasi komunitas literasi",
      "Kurasi agenda & laporan acara",
      "Kurasi & perbaikan pin Peta Sudut Baca",
    ],
  },
  {
    role: "trust_safety",
    label: "Trust & Safety",
    summary:
      "Penanganan pelanggaran akun, takedown konten, laporan acara/spot & forensik DRM.",
    capabilities: [
      "Ban/unban akun & cabut sesi perangkat",
      "Takedown buku & kurasi status komunitas bermasalah",
      "Moderasi UGC, laporan acara & sudut baca",
      "Forensik watermark DRM & banding pembekuan",
      "Baca log audit sistem",
    ],
  },
  {
    role: "support_viewer",
    label: "Support Viewer",
    summary:
      "Akses baca lintas divisi untuk dukungan pelanggan tanpa izin mutasi sensitif.",
    capabilities: [
      "Baca dashboard operasional (non-keuangan)",
      "Baca direktori pengguna, katalog & mitra",
      "Baca transaksi & daftar agenda",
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
// the web app. The API never relies on it: it asks Better Auth, which reads the
// stored role on every request.
export function roleHasPermission(
  role: string | null | undefined,
  permissions: Permissions,
) {
  const names = parseUserRoles(role);
  return names.some((name) => {
    if (!Object.hasOwn(roles, name)) return false;
    return roles[name as AppRole].authorize(permissions).success;
  });
}
