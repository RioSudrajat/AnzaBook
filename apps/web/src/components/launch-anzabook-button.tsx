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
        "group inline-flex shrink-0 items-center rounded-full border text-left transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-focus)]",
        isLight
          ? "border-white/20 bg-[#F6F2E9] text-[#13110F] shadow-[0_14px_30px_-14px_rgba(0,0,0,0.65)]"
          : "border-foreground/15 bg-foreground text-background shadow-[0_14px_30px_-14px_rgba(19,17,15,0.52)]",
        isSm
          ? "min-h-[48px] gap-2.5 px-5 py-2"
          : "min-h-[60px] gap-3.5 px-7 py-2.5",
        className,
      )}
    >
      <AnzaLogoMark
        className={cn(
          "shrink-0 transition-transform duration-200 group-hover:scale-105",
          isLight ? "text-[#13110F]" : "text-background",
          isSm ? "size-6" : "size-8",
        )}
      />
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            "font-mono font-medium tracking-[0.06em] uppercase opacity-75",
            isSm ? "text-[9.5px]" : "text-[10.5px]",
          )}
        >
          Web App
        </span>
        <span
          className={cn(
            "font-sans font-semibold tracking-[-0.02em] leading-none whitespace-nowrap",
            isSm ? "mt-0.5 text-[15px]" : "mt-1 text-[19px]",
          )}
        >
          Launch AnzaBook
        </span>
      </span>
    </Link>
  );
}
