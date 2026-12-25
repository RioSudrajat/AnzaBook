import { useState } from "react";
import { isUsableAssetUrl } from "@/lib/media-url";
import { cn } from "@/lib/utils";
import { getEntityInitial } from "./entity-identity";

const SIZE_CLASSES = {
  "2xs": "size-4 text-[9px]",
  xs: "size-8 text-xs",
  sm: "size-9 text-xs",
  md: "size-10 text-sm",
  lg: "size-12 text-base",
  xl: "size-14 text-lg",
} as const;

const SHAPE_CLASSES = {
  circle: "rounded-full",
  rounded: "rounded-xl",
} as const;

export function EntityAvatar({
  src,
  name,
  size = "md",
  shape = "circle",
  fit = "cover",
  className,
}: {
  src?: string | null;
  name: string;
  size?: keyof typeof SIZE_CLASSES;
  shape?: keyof typeof SHAPE_CLASSES;
  fit?: "cover" | "contain";
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const usable = isUsableAssetUrl(src) && failedSrc !== src;
  const initial = getEntityInitial(name);

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-[var(--color-rule)] bg-[var(--color-paper-3)] font-serif font-bold text-foreground select-none",
        SIZE_CLASSES[size],
        SHAPE_CLASSES[shape],
        className,
      )}
    >
      {usable ? (
        <img
          src={src!}
          alt={name}
          loading="lazy"
          onError={() => setFailedSrc(src ?? null)}
          className={cn(
            "size-full",
            fit === "contain"
              ? "object-contain p-1 bg-[var(--color-paper)]"
              : "object-cover",
          )}
        />
      ) : (
        <span aria-hidden="true">{initial}</span>
      )}
    </span>
  );
}
