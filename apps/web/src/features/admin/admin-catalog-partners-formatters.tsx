import { useEffect, useState } from "react";
import { findCountryByCode } from "@starter/shared/geo/countries";
import type { BookDistributionModel } from "@starter/shared/types";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { FlagIcon, countryCodeToFlagEmoji } from "@/components/ui/flag-icon";
import {
  adminBadgeToneClass,
  type AdminBadgeTone,
} from "./admin-finance-formatters";

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);

  return reduced;
}

export function formatBookPolicyLabel(policy: BookDistributionModel): string {
  switch (policy) {
    case "free_open":
      return "Gratis Terbuka";
    case "single_purchase":
      return "Beli Putus";
    default:
      return "Langganan Nakama";
  }
}

export function formatSecurityLevelLabel(level: string): string {
  switch (level) {
    case "strict_blur":
      return "Ketat (Watermark + Anti-Capture)";
    case "watermark_only":
      return "Ringan (Watermark Saja)";
    default:
      return "Standar (Watermark + Blur)";
  }
}

export function formatPartnerVerificationStatus(status: string): {
  label: string;
  tone: AdminBadgeTone;
} {
  switch (status) {
    case "verified":
      return { label: "Terverifikasi", tone: "verified" };
    case "rejected":
      return { label: "Ditolak", tone: "danger" };
    default:
      return { label: "Menunggu", tone: "warning" };
  }
}

export function PartnerVerificationPill({
  status,
  entityType,
}: {
  status: string;
  entityType: "publisher" | "author" | "community";
}) {
  const meta = formatPartnerVerificationStatus(status);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${adminBadgeToneClass(meta.tone)}`}
    >
      {status === "verified" && (
        <VerifiedBadge entityType={entityType} size="xs" />
      )}
      <span>{meta.label}</span>
    </span>
  );
}

export function formatRegistrationTypeLabel(
  type: string | null | undefined,
): string {
  switch (type) {
    case "isbn_prefix":
      return "Prefiks ISBN";
    case "association_member":
      return "Anggota Asosiasi (IKAPI)";
    case "business_entity":
      return "Badan Usaha / NIB";
    case "indie_imprint":
      return "Imprint Independen";
    default:
      return "Belum diisi";
  }
}

export function formatCommunityTypeLabel(
  type: string | null | undefined,
): string {
  switch (type) {
    case "author":
      return "Lingkar Penulis";
    case "publisher":
      return "Agenda Penerbit";
    default:
      return "Komunitas Pembaca";
  }
}

export function formatPublisherMemberRoleLabel(role: string): string {
  switch (role) {
    case "owner":
      return "Pemilik (Owner)";
    case "editor":
      return "Editor Redaksi";
    case "finance":
      return "Staf Keuangan";
    default:
      return role;
  }
}

export function formatCommunityMemberRoleLabel(role: string): string {
  switch (role) {
    case "owner":
      return "Pemilik (Owner)";
    case "admin":
      return "Pengelola (Admin)";
    case "checkin_staff":
      return "Petugas Check-in";
    case "member":
      return "Anggota";
    default:
      return role;
  }
}

export function formatAudioDuration(
  seconds: number | null | undefined,
): string {
  if (!seconds || seconds <= 0) return "-";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatCountryName(
  countryCode: string | null | undefined,
): string {
  const normalized = (countryCode || "").trim().toUpperCase();
  if (!normalized) return "-";
  return findCountryByCode(normalized)?.nameId ?? normalized;
}

export function formatCountryOptionLabel(countryCode: string): string {
  const normalized = countryCode.trim().toUpperCase();
  const name = findCountryByCode(normalized)?.nameId ?? normalized;
  const emoji = countryCodeToFlagEmoji(normalized);
  return emoji ? `${emoji} ${name} (${normalized})` : `${name} (${normalized})`;
}

export function CountryFlagLabel({
  code,
  size = "sm",
  showCode = false,
  className = "",
}: {
  code: string | null | undefined;
  size?: "sm" | "md";
  showCode?: boolean;
  className?: string;
}) {
  const normalized = (code || "").trim().toUpperCase();
  if (!normalized) return <span>-</span>;
  const name = formatCountryName(normalized);
  return (
    <span className={`inline-flex items-center gap-1.5 min-w-0 ${className}`}>
      <FlagIcon
        lang={normalized}
        size={size}
        title={`${name} (${normalized})`}
      />
      <span className="truncate">{name}</span>
      {showCode && (
        <span className="font-mono text-[11px] text-muted-foreground shrink-0">
          {normalized}
        </span>
      )}
    </span>
  );
}

export function SafePartnerAvatar({
  src,
  name,
  size = "sm",
}: {
  src: string | null | undefined;
  name: string;
  size?: "sm" | "md";
}) {
  return (
    <EntityAvatar
      src={src}
      name={name}
      size={size === "md" ? "xl" : "md"}
      shape="rounded"
    />
  );
}
