import type * as React from "react";
import { cn } from "cn";

function Skeleton({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn(
        "animate-pulse motion-reduce:animate-none rounded-md bg-[var(--color-paper-3)]/85 dark:bg-muted/70",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
