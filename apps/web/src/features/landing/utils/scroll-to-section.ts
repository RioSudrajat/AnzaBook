import type Lenis from "lenis";

export function scrollToLandingSection(
  hash: string,
  lenis: Lenis | null,
  behavior: ScrollBehavior = "smooth",
) {
  const id = hash.replace(/^#/, "");
  const target = document.getElementById(id);
  if (!target) return;

  if (lenis) {
    lenis.scrollTo(target, { offset: -72 });
  } else {
    target.scrollIntoView({ behavior, block: "start" });
  }

  window.history.replaceState(null, "", `#${id}`);
}
