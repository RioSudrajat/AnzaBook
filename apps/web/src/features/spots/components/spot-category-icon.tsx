import {
  Armchair,
  BookOpen,
  Coffee,
  Library,
  Store,
  type LucideIcon,
} from "lucide-react";
import type { SpotCategory } from "../types";

export const SPOT_CATEGORY_ICON_MAP: Record<SpotCategory, LucideIcon> = {
  book_cafe: Coffee,
  library: Library,
  tbm: BookOpen,
  indie_bookstore: Store,
  reading_lounge: Armchair,
};

export function SpotCategoryIcon({
  category,
  className = "size-3.5 shrink-0",
}: {
  category: SpotCategory;
  className?: string;
}) {
  const Icon = SPOT_CATEGORY_ICON_MAP[category];
  return <Icon className={className} aria-hidden="true" />;
}
