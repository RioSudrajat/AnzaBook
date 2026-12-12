import { useState } from "react";
import { findCountryByCode } from "@starter/shared/geo/countries";
import { cn } from "@/lib/utils";

type FlagIconProps = {
  lang: "id" | "en" | "us" | "gb" | string;
  className?: string;
  size?: "sm" | "md" | "lg";
  title?: string;
};

const LOCAL_SVG_FLAGS: Record<string, string> = {
  id: "/flags/id.svg",
  en: "/flags/en.svg",
  gb: "/flags/gb.svg",
  us: "/flags/us.svg",
  my: "/flags/my.svg",
  sg: "/flags/sg.svg",
  jp: "/flags/jp.svg",
  au: "/flags/au.svg",
  de: "/flags/de.svg",
  nl: "/flags/nl.svg",
  fr: "/flags/fr.svg",
};

const LANG_LABEL_OVERRIDES: Record<string, { alt: string; label: string }> = {
  en: {
    alt: "Bendera Inggris (English)",
    label: "English",
  },
};

const SIZE_CLASSES = {
  sm: "w-4 h-2.5",
  md: "w-5 h-3.5",
  lg: "w-6 h-4",
};

const FALLBACK_TEXT_CLASSES = {
  sm: "text-[11px] leading-none",
  md: "text-sm leading-none",
  lg: "text-base leading-none",
};

export function countryCodeToFlagEmoji(
  code: string | null | undefined,
): string {
  const normalized = (code || "").trim().toUpperCase();
  const iso = normalized === "EN" ? "GB" : normalized;
  if (!/^[A-Z]{2}$/.test(iso)) return "";
  return String.fromCodePoint(
    0x1f1e6 + (iso.charCodeAt(0) - 65),
    0x1f1e6 + (iso.charCodeAt(1) - 65),
  );
}

export function FlagIcon({
  lang,
  className,
  size = "md",
  title,
}: FlagIconProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const normalized = (lang || "").toLowerCase().trim();
  const upper = normalized.toUpperCase();
  const country = findCountryByCode(upper === "EN" ? "GB" : upper);
  const override = LANG_LABEL_OVERRIDES[normalized];
  const label = override?.label ?? country?.nameId ?? upper;
  const alt = override?.alt ?? `Bendera ${label}`;
  const tooltip = title || label;
  const localSvg = LOCAL_SVG_FLAGS[normalized];

  if (localSvg && !imgFailed) {
    return (
      <img
        src={localSvg}
        alt={alt}
        title={tooltip}
        loading="eager"
        decoding="sync"
        onError={() => setImgFailed(true)}
        className={cn(
          SIZE_CLASSES[size],
          "object-cover rounded-[2px] shadow-xs ring-1 ring-black/15 dark:ring-white/20 inline-block align-middle shrink-0 transition-transform select-none",
          className,
        )}
      />
    );
  }

  const emoji = countryCodeToFlagEmoji(upper);
  return (
    <span
      role="img"
      aria-label={alt}
      title={tooltip}
      className={cn(
        "inline-flex items-center justify-center align-middle shrink-0 select-none",
        FALLBACK_TEXT_CLASSES[size],
        className,
      )}
    >
      {emoji || upper}
    </span>
  );
}
