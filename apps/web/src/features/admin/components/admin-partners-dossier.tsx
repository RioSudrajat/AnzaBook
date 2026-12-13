import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  Globe,
  Link2,
  MapPin,
  Trash2,
  Unlink,
  UserPlus,
  X,
  XCircle,
} from "lucide-react";
import { WORLD_COUNTRIES } from "@starter/shared/geo/countries";
import type {
  AdminPartnerAuthorDossierDto,
  AdminPartnerCommunityDossierDto,
  AdminPartnerMemberDto,
  AdminPartnerPublisherDossierDto,
  VerificationDocumentDto,
} from "@starter/shared/types";
import { FlagIcon } from "@/components/ui/flag-icon";
import { BookCover } from "@/features/books/components/book-cover";
import { ApiError } from "@/lib/api/client";
import { isUsableAssetUrl } from "@/lib/media-url";
import { formatAuditActionLabel } from "../admin-user-formatters";
import {
  safeExternalHref,
  safeSocialHref,
  type SocialHrefPlatform,
} from "@/lib/safe-url";
import {
  CountryFlagLabel,
  PartnerVerificationPill,
  SafePartnerAvatar,
  formatBookPolicyLabel,
  formatCommunityMemberRoleLabel,
  formatCommunityTypeLabel,
  formatCountryOptionLabel,
  formatPublisherMemberRoleLabel,
  formatRegistrationTypeLabel,
} from "../admin-catalog-partners-formatters";
import {
  adminBadgeToneClass,
  formatDateTimeId,
} from "../admin-finance-formatters";

function getErr(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return fallback;
}

const SOCIAL_PLATFORMS: ReadonlyArray<{
  key: string;
  platform: SocialHrefPlatform;
  label: string;
}> = [
  { key: "website", platform: "website", label: "Situs Web" },
  { key: "instagram", platform: "instagram", label: "Instagram" },
  { key: "twitter", platform: "twitter", label: "X / Twitter" },
  { key: "linkedin", platform: "linkedin", label: "LinkedIn" },
  { key: "whatsapp", platform: "whatsapp", label: "WhatsApp" },
];

function VerificationDocumentsBlock({
  documents,
}: {
  documents: VerificationDocumentDto[];
}) {
  return (
    <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-2">
      <p className="text-xs font-semibold text-foreground">
        Dokumen Legalitas & Portofolio ({documents.length})
      </p>
      {documents.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Belum ada dokumen verifikasi yang dilampirkan.
        </p>
      ) : (
        <ul className="space-y-1.5 text-xs">
          {documents.map((doc, idx) => {
            const href = safeExternalHref(doc.url);
            return (
              <li
                key={`${doc.title}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-2"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <FileText
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="truncate font-medium text-foreground">
                    {doc.title || `Dokumen #${idx + 1}`}
                  </span>
                </span>
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-[var(--color-rule)] px-2.5 text-[11px] font-semibold text-foreground hover:bg-muted"
                  >
                    Buka
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="text-[11px] text-muted-foreground">
                    Tautan tidak aman
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SocialLinksBlock({
  socialLinks,
}: {
  socialLinks: Record<string, string | undefined> | null;
}) {
  if (!socialLinks) return null;
  const resolved = SOCIAL_PLATFORMS.map((entry) => {
    const raw = socialLinks[entry.key];
    const href = safeSocialHref(raw, entry.platform);
    return href ? { label: entry.label, href } : null;
  }).filter((item): item is { label: string; href: string } => Boolean(item));

  if (resolved.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {resolved.map((item) => (
        <a
          key={item.label}
          href={item.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-muted"
        >
          <Globe
            className="size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
          {item.label}
          <ExternalLink className="size-3 opacity-70" aria-hidden="true" />
        </a>
      ))}
    </div>
  );
}

function AuditTrailBlock({
  logs,
}: {
  logs: AdminPartnerPublisherDossierDto["recentAuditLogs"];
}) {
  return (
    <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-2">
      <p className="text-xs font-semibold text-foreground">
        Riwayat Audit Mitra (10 Terbaru)
      </p>
      {logs.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Belum ada catatan audit untuk mitra ini.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--color-rule)] text-xs">
          {logs.map((log) => (
            <li key={log.id} className="py-2 space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-foreground">
                  {formatAuditActionLabel(log.action)}
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {formatDateTimeId(log.createdAt)}
                </span>
              </div>
              <p className="text-muted-foreground">
                {log.actorName} ({log.actorRole})
                {log.reason ? ` · ${log.reason}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MemberRosterSection({
  kind,
  members,
  canManage,
  isMutating,
  onAddMember,
  onUpdateRole,
  onRequestRemove,
}: {
  kind: "publisher" | "community";
  members: AdminPartnerMemberDto[];
  canManage: boolean;
  isMutating: boolean;
  onAddMember: (payload: {
    email: string;
    role: string;
    reason: string;
  }) => Promise<void>;
  onUpdateRole: (
    memberId: string,
    payload: { role: string; reason: string },
  ) => Promise<void>;
  onRequestRemove: (member: AdminPartnerMemberDto) => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState(kind === "publisher" ? "editor" : "admin");
  const [reason, setReason] = useState("");
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editRole, setEditRole] = useState("");
  const [editReason, setEditReason] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const ownerCount = members.filter((m) => m.role === "owner").length;
  const roleOptions =
    kind === "publisher"
      ? [
          { value: "owner", label: formatPublisherMemberRoleLabel("owner") },
          { value: "editor", label: formatPublisherMemberRoleLabel("editor") },
          {
            value: "finance",
            label: formatPublisherMemberRoleLabel("finance"),
          },
        ]
      : [
          { value: "owner", label: formatCommunityMemberRoleLabel("owner") },
          { value: "admin", label: formatCommunityMemberRoleLabel("admin") },
          {
            value: "checkin_staff",
            label: formatCommunityMemberRoleLabel("checkin_staff"),
          },
          { value: "member", label: formatCommunityMemberRoleLabel("member") },
        ];

  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) {
      setLocalError("Catatan audit penambahan pengurus minimal 5 karakter.");
      return;
    }
    try {
      await onAddMember({
        email: email.trim(),
        role,
        reason: trimmedReason,
      });
      setEmail("");
      setReason("");
    } catch (err) {
      setLocalError(getErr(err, "Gagal menambahkan pengurus."));
    }
  };

  const handleRoleUpdateSubmit = async (e: FormEvent, memberId: string) => {
    e.preventDefault();
    setLocalError(null);
    const trimmedReason = editReason.trim();
    if (trimmedReason.length < 5) {
      setLocalError("Alasan perubahan peran minimal 5 karakter.");
      return;
    }
    try {
      await onUpdateRole(memberId, {
        role: editRole,
        reason: trimmedReason,
      });
      setEditingMemberId(null);
      setEditReason("");
    } catch (err) {
      setLocalError(getErr(err, "Gagal memperbarui peran pengurus."));
    }
  };

  return (
    <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-foreground">
          Daftar Pengurus ({members.length})
        </p>
        <span className="font-mono text-[11px] text-muted-foreground">
          {ownerCount} Pemilik (Owner)
        </span>
      </div>

      {localError && (
        <p
          role="alert"
          className={`rounded-xl border px-3 py-2 text-xs font-medium ${adminBadgeToneClass("danger")}`}
        >
          {localError}
        </p>
      )}

      {members.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Belum ada pengurus terdaftar.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--color-rule)] text-xs">
          {members.map((m) => {
            const isSoleOwner = m.role === "owner" && ownerCount <= 1;
            const roleLabel =
              kind === "publisher"
                ? formatPublisherMemberRoleLabel(m.role)
                : formatCommunityMemberRoleLabel(m.role);
            const isEditing = editingMemberId === m.id;

            return (
              <li key={m.id} className="py-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        to="/admin/users/$userId"
                        params={{ userId: m.userId }}
                        className="font-semibold text-foreground hover:underline"
                      >
                        {m.name}
                      </Link>
                      <span className="rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2 py-0.5 text-[11px] font-medium text-foreground">
                        {roleLabel}
                      </span>
                      {!m.emailVerified && (
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${adminBadgeToneClass("warning")}`}
                        >
                          Email belum verifikasi
                        </span>
                      )}
                      {m.banned && (
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${adminBadgeToneClass("danger")}`}
                        >
                          Diblokir
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {m.email}
                      {m.username ? ` · @${m.username}` : ""}
                    </p>
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() => {
                          setLocalError(null);
                          if (isEditing) {
                            setEditingMemberId(null);
                          } else {
                            setEditingMemberId(m.id);
                            setEditRole(m.role);
                            setEditReason("");
                          }
                        }}
                        className="min-h-10 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 text-[11px] font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
                      >
                        {isEditing ? "Batal" : "Ubah Peran"}
                      </button>
                      <button
                        type="button"
                        disabled={isMutating || isSoleOwner}
                        title={
                          isSoleOwner
                            ? "Tambahkan Pemilik baru sebelum menghapus Pemilik terakhir"
                            : `Hapus ${m.name}`
                        }
                        onClick={() => onRequestRemove(m)}
                        aria-label={`Hapus pengurus ${m.name}`}
                        className={`inline-flex size-10 items-center justify-center rounded-lg border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${adminBadgeToneClass("danger")}`}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {canManage && isEditing && (
                  <form
                    onSubmit={(e) => void handleRoleUpdateSubmit(e, m.id)}
                    className="grid grid-cols-1 gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3 sm:grid-cols-3"
                  >
                    <div>
                      <label
                        htmlFor={`edit-role-${m.id}`}
                        className="block text-[11px] font-semibold mb-1"
                      >
                        Peran Baru
                      </label>
                      <select
                        id={`edit-role-${m.id}`}
                        value={editRole}
                        onChange={(e) => setEditRole(e.target.value)}
                        className="min-h-10 w-full rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 text-xs"
                      >
                        {roleOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label
                        htmlFor={`edit-role-reason-${m.id}`}
                        className="block text-[11px] font-semibold mb-1"
                      >
                        Alasan Audit (min. 5 karakter)
                      </label>
                      <div className="flex gap-2">
                        <input
                          id={`edit-role-reason-${m.id}`}
                          type="text"
                          required
                          value={editReason}
                          onChange={(e) => setEditReason(e.target.value)}
                          placeholder="Contoh: Alih peran redaksi"
                          className="min-h-10 flex-1 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs"
                        />
                        <button
                          type="submit"
                          disabled={isMutating}
                          className="min-h-10 rounded-lg bg-foreground px-3 text-xs font-semibold text-background cursor-pointer disabled:opacity-50"
                        >
                          Simpan
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canManage && (
        <form
          onSubmit={handleAddSubmit}
          className="space-y-3 border-t border-[var(--color-rule)] pt-3"
        >
          <p className="text-xs font-semibold text-foreground">
            Tambah atau Alihkan Pengurus via Email
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor={`add-member-email-${kind}`}
                className="block text-[11px] font-semibold mb-1"
              >
                Email Akun Terdaftar
              </label>
              <input
                id={`add-member-email-${kind}`}
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@domain.com"
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs"
              />
            </div>
            <div>
              <label
                htmlFor={`add-member-role-${kind}`}
                className="block text-[11px] font-semibold mb-1"
              >
                Peran
              </label>
              <select
                id={`add-member-role-${kind}`}
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 text-xs"
              >
                {roleOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label
              htmlFor={`add-member-reason-${kind}`}
              className="block text-[11px] font-semibold mb-1"
            >
              Catatan Audit Penambahan (wajib, min. 5 karakter)
            </label>
            <input
              id={`add-member-reason-${kind}`}
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Contoh: Pemulihan akses owner atau penunjukan editor baru"
              className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={isMutating}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <UserPlus className="size-3.5" aria-hidden="true" />
            {isMutating ? "Memproses..." : "Tambah / Perbarui Pengurus"}
          </button>
        </form>
      )}
    </div>
  );
}

export function PublisherDossierBody({
  dossier,
  canManage,
  isMutating,
  onApprove,
  onOpenReject,
  onSaveLegality,
  onAddMember,
  onUpdateMemberRole,
  onRequestRemoveMember,
  onClose,
}: {
  dossier: AdminPartnerPublisherDossierDto;
  canManage: boolean;
  isMutating: boolean;
  onApprove: () => void;
  onOpenReject: () => void;
  onSaveLegality: (payload: {
    countryCode: string;
    registrationType:
      | "isbn_prefix"
      | "association_member"
      | "business_entity"
      | "indie_imprint"
      | null;
    registrationNumber: string | null;
    ikapiNumber: string | null;
    city: string | null;
    reason: string;
  }) => Promise<void>;
  onAddMember: (payload: {
    email: string;
    role: string;
    reason: string;
  }) => Promise<void>;
  onUpdateMemberRole: (
    memberId: string,
    payload: { role: string; reason: string },
  ) => Promise<void>;
  onRequestRemoveMember: (member: AdminPartnerMemberDto) => void;
  onClose: () => void;
}) {
  const [countryCode, setCountryCode] = useState(dossier.countryCode || "ID");
  const [regType, setRegType] = useState(dossier.registrationType ?? "");
  const [regNumber, setRegNumber] = useState(dossier.registrationNumber ?? "");
  const [ikapiNumber, setIkapiNumber] = useState(dossier.ikapiNumber ?? "");
  const [city, setCity] = useState(dossier.city ?? "");
  const [legalityReason, setLegalityReason] = useState("");
  const [legalityError, setLegalityError] = useState<string | null>(null);

  const handleLegalitySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLegalityError(null);
    const trimmedReason = legalityReason.trim();
    if (trimmedReason.length < 5) {
      setLegalityError("Alasan koreksi legalitas minimal 5 karakter.");
      return;
    }
    try {
      await onSaveLegality({
        countryCode: countryCode.trim().toUpperCase(),
        registrationType: (regType || null) as
          | "isbn_prefix"
          | "association_member"
          | "business_entity"
          | "indie_imprint"
          | null,
        registrationNumber: regNumber.trim() || null,
        ikapiNumber: ikapiNumber.trim() || null,
        city: city.trim() || null,
        reason: trimmedReason,
      });
      setLegalityReason("");
    } catch (err) {
      setLegalityError(getErr(err, "Gagal memperbarui legalitas penerbit."));
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--color-rule)] px-5 py-4">
        <div className="flex items-start gap-3 min-w-0">
          <SafePartnerAvatar
            src={dossier.logoUrl}
            name={dossier.name}
            size="md"
          />
          <div className="min-w-0">
            <h3
              id="partner-dossier-title"
              className="font-serif text-lg font-bold text-foreground"
            >
              {dossier.name}
            </h3>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <span className="font-mono">/p/{dossier.slug}</span>
              <span aria-hidden="true">·</span>
              <CountryFlagLabel
                code={dossier.countryCode}
                size="sm"
                showCode
                className="text-foreground/90"
              />
              {dossier.city && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{dossier.city}</span>
                </>
              )}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <PartnerVerificationPill
                status={dossier.verificationStatus}
                entityType="publisher"
              />
              {dossier.verifiedAt && (
                <span className="font-mono text-[11px] text-muted-foreground">
                  Diverifikasi {formatDateTimeId(dossier.verifiedAt)}
                </span>
              )}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup dossier penerbit"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] hover:bg-muted cursor-pointer"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {isUsableAssetUrl(dossier.headerImageUrl) && (
          <img
            src={dossier.headerImageUrl}
            alt={`Banner ${dossier.name}`}
            className="h-32 w-full rounded-xl object-cover border border-[var(--color-rule)]"
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3">
          <Link
            to="/p/$slug"
            params={{ slug: dossier.slug }}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-foreground hover:underline"
          >
            <ExternalLink className="size-3.5" aria-hidden="true" />
            Pratinjau Halaman Penerbit (/p/{dossier.slug})
          </Link>

          {canManage && (
            <div className="flex flex-wrap items-center gap-2">
              {dossier.verificationStatus !== "verified" && (
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={onApprove}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold cursor-pointer disabled:opacity-50 ${adminBadgeToneClass("verified")}`}
                >
                  <CheckCircle2
                    className="size-3.5 text-[var(--color-verified)]"
                    aria-hidden="true"
                  />
                  Setujui Penerbit
                </button>
              )}
              {dossier.verificationStatus !== "rejected" && (
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={onOpenReject}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold cursor-pointer disabled:opacity-50 ${adminBadgeToneClass("danger")}`}
                >
                  <XCircle className="size-3.5" aria-hidden="true" />
                  {dossier.verificationStatus === "verified"
                    ? "Cabut Verifikasi"
                    : "Tolak Pengajuan"}
                </button>
              )}
            </div>
          )}
        </div>

        {dossier.rejectionReason && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${adminBadgeToneClass("danger")}`}
          >
            <p className="font-semibold">Catatan Penolakan / Pencabutan:</p>
            <p className="mt-0.5">{dossier.rejectionReason}</p>
          </div>
        )}

        <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-2 text-xs">
          <p className="font-semibold text-foreground">Profil & Kontak</p>
          <p className="text-muted-foreground leading-relaxed">
            {dossier.description || "Belum ada deskripsi penerbit."}
          </p>
          <dl className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-2">
            <div>
              <dt className="text-[11px] text-muted-foreground">
                Email Kontak
              </dt>
              <dd className="font-mono text-foreground">
                {dossier.contactEmail || "-"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">Alamat</dt>
              <dd className="text-foreground">{dossier.address || "-"}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">
                Katalog Buku
              </dt>
              <dd className="font-mono tabular-nums text-foreground">
                {dossier.activeBooksCount} tayang / {dossier.booksCount} total
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">
                Tanggal Daftar
              </dt>
              <dd className="font-mono text-foreground">
                {formatDateTimeId(dossier.createdAt)}
              </dd>
            </div>
          </dl>
        </div>

        <SocialLinksBlock socialLinks={dossier.socialLinks} />
        <VerificationDocumentsBlock documents={dossier.verificationDocuments} />

        <form
          onSubmit={handleLegalitySubmit}
          className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-3"
        >
          <p className="text-xs font-semibold text-foreground">
            Legalitas Global Penerbit
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="pub-country"
                className="flex items-center gap-1.5 text-[11px] font-semibold mb-1"
              >
                <FlagIcon lang={countryCode} size="sm" />
                <span>Negara Operasional</span>
              </label>
              <select
                id="pub-country"
                disabled={!canManage}
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 text-xs disabled:opacity-65"
              >
                {!WORLD_COUNTRIES.some((c) => c.code === countryCode) &&
                  countryCode && (
                    <option value={countryCode}>
                      {formatCountryOptionLabel(countryCode)}
                    </option>
                  )}
                {WORLD_COUNTRIES.map((country) => (
                  <option key={country.code} value={country.code}>
                    {formatCountryOptionLabel(country.code)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="pub-reg-type"
                className="block text-[11px] font-semibold mb-1"
              >
                Jenis Registrasi
              </label>
              <select
                id="pub-reg-type"
                disabled={!canManage}
                value={regType}
                onChange={(e) => setRegType(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 text-xs disabled:opacity-65"
              >
                <option value="">Belum diisi</option>
                <option value="association_member">
                  {formatRegistrationTypeLabel("association_member")}
                </option>
                <option value="isbn_prefix">
                  {formatRegistrationTypeLabel("isbn_prefix")}
                </option>
                <option value="business_entity">
                  {formatRegistrationTypeLabel("business_entity")}
                </option>
                <option value="indie_imprint">
                  {formatRegistrationTypeLabel("indie_imprint")}
                </option>
              </select>
            </div>
            <div>
              <label
                htmlFor="pub-reg-number"
                className="block text-[11px] font-semibold mb-1"
              >
                Nomor Registrasi
              </label>
              <input
                id="pub-reg-number"
                type="text"
                disabled={!canManage}
                value={regNumber}
                onChange={(e) => setRegNumber(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 font-mono text-xs disabled:opacity-65"
              />
            </div>
            <div>
              <label
                htmlFor="pub-ikapi"
                className="block text-[11px] font-semibold mb-1"
              >
                Nomor IKAPI (Kompatibel ID)
              </label>
              <input
                id="pub-ikapi"
                type="text"
                disabled={!canManage}
                value={ikapiNumber}
                onChange={(e) => setIkapiNumber(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 font-mono text-xs disabled:opacity-65"
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="pub-city"
                className="block text-[11px] font-semibold mb-1"
              >
                Kota
              </label>
              <input
                id="pub-city"
                type="text"
                disabled={!canManage}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs disabled:opacity-65"
              />
            </div>
          </div>

          {canManage && (
            <>
              <div>
                <label
                  htmlFor="pub-legality-reason"
                  className="block text-[11px] font-semibold mb-1"
                >
                  Alasan Koreksi Legalitas (min. 5 karakter)
                </label>
                <input
                  id="pub-legality-reason"
                  type="text"
                  required
                  value={legalityReason}
                  onChange={(e) => setLegalityReason(e.target.value)}
                  placeholder="Contoh: Koreksi nomor registrasi sesuai lampiran NIB"
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs"
                />
              </div>
              {legalityError && (
                <p
                  role="alert"
                  className={`rounded-xl border px-3 py-2 text-xs font-medium ${adminBadgeToneClass("danger")}`}
                >
                  {legalityError}
                </p>
              )}
              <button
                type="submit"
                disabled={isMutating}
                className="min-h-11 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                Simpan Koreksi Legalitas
              </button>
            </>
          )}
        </form>

        <MemberRosterSection
          kind="publisher"
          members={dossier.members}
          canManage={canManage}
          isMutating={isMutating}
          onAddMember={onAddMember}
          onUpdateRole={onUpdateMemberRole}
          onRequestRemove={onRequestRemoveMember}
        />

        <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-2.5">
          <p className="text-xs font-semibold text-foreground">
            Buku Terbitan Penerbit ({dossier.recentBooks.length} terbaru)
          </p>
          {dossier.recentBooks.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Belum ada buku terbitan di bawah penerbit ini.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--color-rule)] text-xs">
              {dossier.recentBooks.map((book) => (
                <li
                  key={book.id}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <BookCover
                      book={{
                        title: book.title,
                        author: book.author,
                        coverUrl: book.coverUrl,
                        coverColor: book.coverColor,
                        publishedYear: book.publishedYear,
                        genres: book.genres,
                      }}
                      className="w-10 shrink-0"
                      decorative
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground truncate">
                        {book.title}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {book.author} ·{" "}
                        {formatBookPolicyLabel(book.digitalPolicy)}
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/admin/catalog"
                    search={{ bookId: book.id }}
                    className="inline-flex min-h-9 shrink-0 items-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 text-[11px] font-semibold text-foreground hover:bg-muted"
                  >
                    Buka
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <AuditTrailBlock logs={dossier.recentAuditLogs} />
      </div>
    </div>
  );
}

export function AuthorDossierBody({
  dossier,
  canManage,
  isMutating,
  onApprove,
  onOpenReject,
  onLinkBook,
  onUnlinkBook,
  onClose,
}: {
  dossier: AdminPartnerAuthorDossierDto;
  canManage: boolean;
  isMutating: boolean;
  onApprove: () => void;
  onOpenReject: () => void;
  onLinkBook: (payload: {
    bookId: string;
    forceTransfer: boolean;
    reason: string;
  }) => Promise<void>;
  onUnlinkBook: (bookId: string, reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const portfolioHref = safeExternalHref(dossier.portfolioUrl);
  const claimConflict = Boolean(
    dossier.claimedBookId &&
    dossier.claimedBookAuthorUserId &&
    dossier.claimedBookAuthorUserId !== dossier.userId,
  );

  const [bookIdInput, setBookIdInput] = useState("");
  const [forceTransfer, setForceTransfer] = useState(false);
  const [linkReason, setLinkReason] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const [unlinkBookId, setUnlinkBookId] = useState<string | null>(null);
  const [unlinkReason, setUnlinkReason] = useState("");

  const handleLinkSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLinkError(null);
    const trimmedReason = linkReason.trim();
    if (trimmedReason.length < 5) {
      setLinkError("Alasan penautan buku minimal 5 karakter.");
      return;
    }
    try {
      await onLinkBook({
        bookId: bookIdInput.trim(),
        forceTransfer,
        reason: trimmedReason,
      });
      setBookIdInput("");
      setForceTransfer(false);
      setLinkReason("");
    } catch (err) {
      setLinkError(getErr(err, "Gagal menautkan buku ke penulis."));
    }
  };

  const handleConfirmUnlink = async (e: FormEvent, bookId: string) => {
    e.preventDefault();
    setLinkError(null);
    const trimmedReason = unlinkReason.trim();
    if (trimmedReason.length < 5) {
      setLinkError("Alasan pencabutan tautan buku minimal 5 karakter.");
      return;
    }
    try {
      await onUnlinkBook(bookId, trimmedReason);
      setUnlinkBookId(null);
      setUnlinkReason("");
    } catch (err) {
      setLinkError(getErr(err, "Gagal mencabut tautan buku."));
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--color-rule)] px-5 py-4">
        <div className="flex items-start gap-3 min-w-0">
          <SafePartnerAvatar
            src={dossier.avatarUrl}
            name={dossier.displayName}
            size="md"
          />
          <div className="min-w-0">
            <h3
              id="partner-dossier-title"
              className="font-serif text-lg font-bold text-foreground"
            >
              {dossier.displayName}
            </h3>
            <p className="text-xs text-muted-foreground">
              {dossier.userName || "-"} · {dossier.userEmail || dossier.userId}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <PartnerVerificationPill
                status={dossier.status}
                entityType="author"
              />
              {dossier.locationCity && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-0.5 text-[11px] text-muted-foreground">
                  <MapPin className="size-3" aria-hidden="true" />
                  {dossier.locationCity}
                </span>
              )}
              {!dossier.userEmailVerified && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${adminBadgeToneClass("warning")}`}
                >
                  Email belum verifikasi
                </span>
              )}
              {dossier.userBanned && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${adminBadgeToneClass("danger")}`}
                >
                  Akun diblokir
                </span>
              )}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup dossier penulis"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] hover:bg-muted cursor-pointer"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/admin/users/$userId"
              params={{ userId: dossier.userId }}
              className="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-foreground hover:underline"
            >
              <Link2 className="size-3.5" aria-hidden="true" />
              Dossier Akun
            </Link>
            {dossier.userUsername && (
              <Link
                to="/u/$username"
                params={{ username: dossier.userUsername }}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-10 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                <ExternalLink className="size-3.5" aria-hidden="true" />
                /u/{dossier.userUsername}
              </Link>
            )}
          </div>

          {canManage && (
            <div className="flex flex-wrap items-center gap-2">
              {dossier.status !== "verified" && (
                <button
                  type="button"
                  disabled={isMutating || dossier.userBanned || claimConflict}
                  title={
                    dossier.userBanned
                      ? "Akun diblokir tidak dapat disetujui"
                      : claimConflict
                        ? "Buku yang diklaim sudah dimiliki penulis lain"
                        : undefined
                  }
                  onClick={onApprove}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold cursor-pointer disabled:opacity-45 ${adminBadgeToneClass("verified")}`}
                >
                  <CheckCircle2
                    className="size-3.5 text-[var(--color-verified)]"
                    aria-hidden="true"
                  />
                  Setujui Penulis
                </button>
              )}
              {dossier.status !== "rejected" && (
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={onOpenReject}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold cursor-pointer disabled:opacity-50 ${adminBadgeToneClass("danger")}`}
                >
                  <XCircle className="size-3.5" aria-hidden="true" />
                  {dossier.status === "verified"
                    ? "Cabut Verifikasi"
                    : "Tolak Pengajuan"}
                </button>
              )}
            </div>
          )}
        </div>

        {claimConflict && (
          <div
            role="alert"
            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${adminBadgeToneClass("danger")}`}
          >
            <AlertTriangle
              className="size-4 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              <strong>Konflik Klaim Buku:</strong> Buku &ldquo;
              {dossier.claimedBookTitle}&rdquo; sudah tertaut ke penulis lain.
              Persetujuan otomatis diblokir demi mencegah pembajakan royalti.
            </span>
          </div>
        )}

        {dossier.rejectionReason && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${adminBadgeToneClass("danger")}`}
          >
            <p className="font-semibold">Alasan Penolakan / Pencabutan:</p>
            <p className="mt-0.5">{dossier.rejectionReason}</p>
          </div>
        )}

        <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-2 text-xs">
          <p className="font-semibold text-foreground">
            {dossier.status === "verified"
              ? "Profil Penulis Resmi"
              : "Usulan Profil Penulis Resmi (Akan Disinkronkan Saat Disetujui)"}
          </p>
          <p className="text-muted-foreground whitespace-pre-line leading-relaxed">
            {dossier.bio || "Tidak ada bio."}
          </p>
          <dl className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-2">
            <div>
              <dt className="text-[11px] text-muted-foreground">Portofolio</dt>
              <dd>
                {portfolioHref ? (
                  <a
                    href={portfolioHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-foreground hover:underline"
                  >
                    Buka Portofolio
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="text-muted-foreground">-</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">
                Peninjau Terakhir
              </dt>
              <dd className="text-foreground">{dossier.reviewerName || "-"}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">
                Buku Diklaim Saat Pengajuan
              </dt>
              <dd className="text-foreground">
                {dossier.claimedBookTitle ? (
                  <span>
                    {dossier.claimedBookTitle}
                    {dossier.claimedBookSlug
                      ? ` (/books/${dossier.claimedBookSlug})`
                      : ""}
                  </span>
                ) : (
                  "-"
                )}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">
                Tanggal Pengajuan
              </dt>
              <dd className="font-mono text-foreground">
                {formatDateTimeId(dossier.createdAt)}
              </dd>
            </div>
          </dl>
        </div>

        <SocialLinksBlock socialLinks={dossier.socialLinks} />
        <VerificationDocumentsBlock documents={dossier.verificationDocuments} />

        <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-3">
          <p className="text-xs font-semibold text-foreground">
            Buku Tertaut ke Akun Penulis ({dossier.linkedBooks.length})
          </p>

          {linkError && (
            <p
              role="alert"
              className={`rounded-xl border px-3 py-2 text-xs font-medium ${adminBadgeToneClass("danger")}`}
            >
              {linkError}
            </p>
          )}

          {dossier.linkedBooks.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Belum ada buku katalog yang tertaut ke akun penulis ini.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--color-rule)] text-xs">
              {dossier.linkedBooks.map((book) => (
                <li key={book.id} className="py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <BookCover
                        book={{
                          title: book.title,
                          author: book.author,
                          coverUrl: book.coverUrl,
                          coverColor: book.coverColor,
                          publishedYear: book.publishedYear,
                          genres: book.genres,
                        }}
                        className="w-10 shrink-0"
                        decorative
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground truncate">
                          {book.title}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {book.publisherName || "Penulis Independen"} ·{" "}
                          {formatBookPolicyLabel(book.digitalPolicy)}
                        </p>
                      </div>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() => {
                          setLinkError(null);
                          setUnlinkBookId(
                            unlinkBookId === book.id ? null : book.id,
                          );
                          setUnlinkReason("");
                        }}
                        className={`inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${adminBadgeToneClass("danger")}`}
                      >
                        <Unlink className="size-3" aria-hidden="true" />
                        Cabut Tautan
                      </button>
                    )}
                  </div>

                  {canManage && unlinkBookId === book.id && (
                    <form
                      onSubmit={(e) => void handleConfirmUnlink(e, book.id)}
                      className="flex flex-col gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3 sm:flex-row"
                    >
                      <input
                        type="text"
                        required
                        value={unlinkReason}
                        onChange={(e) => setUnlinkReason(e.target.value)}
                        placeholder="Alasan pencabutan tautan (min. 5 karakter)..."
                        aria-label="Alasan pencabutan tautan buku"
                        className="min-h-10 flex-1 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={isMutating}
                        className="min-h-10 rounded-lg bg-[var(--color-error)] px-3 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                      >
                        Konfirmasi Cabut
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}

          {canManage && (
            <form
              onSubmit={handleLinkSubmit}
              className="space-y-2.5 border-t border-[var(--color-rule)] pt-3"
            >
              <p className="text-xs font-semibold text-foreground">
                Tautkan Buku Katalog ke Penulis Ini
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="author-link-book-id"
                    className="block text-[11px] font-semibold mb-1"
                  >
                    ID Buku (UUID)
                  </label>
                  <input
                    id="author-link-book-id"
                    type="text"
                    required
                    value={bookIdInput}
                    onChange={(e) => setBookIdInput(e.target.value)}
                    placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 font-mono text-xs"
                  />
                </div>
                <div>
                  <label
                    htmlFor="author-link-reason"
                    className="block text-[11px] font-semibold mb-1"
                  >
                    Alasan Audit (min. 5 karakter)
                  </label>
                  <input
                    id="author-link-reason"
                    type="text"
                    required
                    value={linkReason}
                    onChange={(e) => setLinkReason(e.target.value)}
                    placeholder="Contoh: Verifikasi klaim naskah terbitan"
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs"
                  />
                </div>
              </div>
              <label className="inline-flex min-h-9 items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={forceTransfer}
                  onChange={(e) => setForceTransfer(e.target.checked)}
                />
                <span>
                  Izinkan pemindahan kepemilikan jika buku sudah tertaut ke
                  penulis lain (sengketa terverifikasi)
                </span>
              </label>
              <div>
                <button
                  type="submit"
                  disabled={isMutating}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <Link2 className="size-3.5" aria-hidden="true" />
                  Tautkan Buku
                </button>
              </div>
            </form>
          )}
        </div>

        <AuditTrailBlock logs={dossier.recentAuditLogs} />
      </div>
    </div>
  );
}

export function CommunityDossierBody({
  dossier,
  canManage,
  canManageMembers = canManage,
  isMutating,
  onApprove,
  onOpenReject,
  onAddMember,
  onUpdateMemberRole,
  onRequestRemoveMember,
  onClose,
}: {
  dossier: AdminPartnerCommunityDossierDto;
  canManage: boolean;
  canManageMembers?: boolean;
  isMutating: boolean;
  onApprove: () => void;
  onOpenReject: () => void;
  onAddMember: (payload: {
    email: string;
    role: string;
    reason: string;
  }) => Promise<void>;
  onUpdateMemberRole: (
    memberId: string,
    payload: { role: string; reason: string },
  ) => Promise<void>;
  onRequestRemoveMember: (member: AdminPartnerMemberDto) => void;
  onClose: () => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--color-rule)] px-5 py-4">
        <div className="flex items-start gap-3 min-w-0">
          <SafePartnerAvatar
            src={dossier.avatarUrl}
            name={dossier.name}
            size="md"
          />
          <div className="min-w-0">
            <h3
              id="partner-dossier-title"
              className="font-serif text-lg font-bold text-foreground"
            >
              {dossier.name}
            </h3>
            <p className="text-xs text-muted-foreground">
              /c/{dossier.slug} · {formatCommunityTypeLabel(dossier.type)} ·{" "}
              {dossier.city || "Global"}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <PartnerVerificationPill
                status={dossier.verificationStatus}
                entityType="community"
              />
              <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                {dossier.eventsCount} acara · {dossier.followersCount} pengikut
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup dossier komunitas"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] hover:bg-muted cursor-pointer"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {isUsableAssetUrl(dossier.coverUrl) && (
          <img
            src={dossier.coverUrl}
            alt={`Sampul ${dossier.name}`}
            className="h-32 w-full rounded-xl object-cover border border-[var(--color-rule)]"
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3">
          <Link
            to="/c/$slug"
            params={{ slug: dossier.slug }}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-foreground hover:underline"
          >
            <ExternalLink className="size-3.5" aria-hidden="true" />
            Pratinjau Halaman Komunitas (/c/{dossier.slug})
          </Link>

          {canManage && (
            <div className="flex flex-wrap items-center gap-2">
              {dossier.verificationStatus !== "verified" && (
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={onApprove}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold cursor-pointer disabled:opacity-50 ${adminBadgeToneClass("verified")}`}
                >
                  <CheckCircle2
                    className="size-3.5 text-[var(--color-verified)]"
                    aria-hidden="true"
                  />
                  Verifikasi Komunitas
                </button>
              )}
              {dossier.verificationStatus !== "rejected" && (
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={onOpenReject}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold cursor-pointer disabled:opacity-50 ${adminBadgeToneClass("danger")}`}
                >
                  <XCircle className="size-3.5" aria-hidden="true" />
                  {dossier.verificationStatus === "verified"
                    ? "Cabut Verifikasi"
                    : "Tolak Pengajuan"}
                </button>
              )}
            </div>
          )}
        </div>

        {dossier.rejectionReason && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${adminBadgeToneClass("danger")}`}
          >
            <p className="font-semibold">Catatan Penolakan / Pencabutan:</p>
            <p className="mt-0.5">{dossier.rejectionReason}</p>
          </div>
        )}

        <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-2 text-xs">
          <p className="font-semibold text-foreground">Deskripsi & Pengaju</p>
          <p className="text-muted-foreground leading-relaxed">
            {dossier.description || "Belum ada deskripsi komunitas."}
          </p>
          <dl className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-2">
            <div>
              <dt className="text-[11px] text-muted-foreground">Pengaju</dt>
              <dd className="text-foreground">
                {dossier.creatorName || "-"}
                {dossier.creatorEmail ? ` (${dossier.creatorEmail})` : ""}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">
                Email Kontak
              </dt>
              <dd className="font-mono text-foreground">
                {dossier.contactEmail || "-"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">
                Tanggal Daftar
              </dt>
              <dd className="font-mono text-foreground">
                {formatDateTimeId(dossier.createdAt)}
              </dd>
            </div>
          </dl>
        </div>

        <SocialLinksBlock socialLinks={dossier.socialLinks} />
        <VerificationDocumentsBlock documents={dossier.verificationDocuments} />

        <MemberRosterSection
          kind="community"
          members={dossier.members}
          canManage={canManageMembers}
          isMutating={isMutating}
          onAddMember={onAddMember}
          onUpdateRole={onUpdateMemberRole}
          onRequestRemove={onRequestRemoveMember}
        />

        <AuditTrailBlock logs={dossier.recentAuditLogs} />
      </div>
    </div>
  );
}
