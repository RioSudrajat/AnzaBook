import { Link } from "@tanstack/react-router";
import { AnzaLogoMark } from "@/components/brand";
import { cn } from "@/lib/utils";

type LaunchAnzaBookButtonProps = {
  /**
   * "auto" adapts via foreground/background tokens (Manila/Obsidian hero).
   * "light" renders a crisp Manila pill for fixed Obsidian dark bands.
   */
  surface?: "auto" | "light";
  size?: "default" | "sm";
  className?: string;
  onClick?: () => void;
};

export function LaunchAnzaBookButton({
  surface = "auto",
  size = "default",
  className,
  onClick,
}: LaunchAnzaBookButtonProps) {
  const isLight = surface === "light";
  const isSm = size === "sm";

  return (
    <Link
      to="/app"
      onClick={onClick}
      className={cn(
        "group inline-flex shrink-0 items-center justify-center rounded-full border text-left transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-focus)]",
        isLight
          ? "border-white/20 bg-[#F6F2E9] text-[#13110F] shadow-[0_10px_24px_-12px_rgba(0,0,0,0.6)]"
          : "border-foreground/15 bg-foreground text-background shadow-[0_10px_24px_-12px_rgba(19,17,15,0.48)]",
        isSm
          ? "min-h-[44px] gap-2 px-4.5 py-2"
          : "min-h-[48px] gap-2.5 px-6 py-2",
        className,
      )}
    >
      <AnzaLogoMark
        className={cn(
          "shrink-0 transition-transform duration-200 group-hover:scale-105",
          isLight ? "text-[#13110F]" : "text-background",
          isSm ? "size-5" : "size-6",
        )}
      />
      <span
        className={cn(
          "font-sans font-semibold tracking-[-0.015em] leading-none whitespace-nowrap",
          isSm ? "text-[14px]" : "text-[15.5px]",
        )}
      >
        Launch AnzaBook
      </span>
    </Link>
  );
}
