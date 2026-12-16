import { describe, expect, it } from "vitest";
import {
  MAX_RECENT_SEARCHES,
  addRecentSearch,
  parseRecentSearches,
  removeRecentSearch,
} from "@starter/shared/recent-searches";

describe("recent searches pure helpers", () => {
  it("normalizes whitespace, deduplicates case-insensitively, and caps at MAX_RECENT_SEARCHES", () => {
    let list: string[] = [];
    for (let i = 1; i <= MAX_RECENT_SEARCHES + 3; i++) {
      list = addRecentSearch(list, `  topik ${i}  `);
    }
    expect(list).toHaveLength(MAX_RECENT_SEARCHES);
    expect(list[0]).toBe(`topik ${MAX_RECENT_SEARCHES + 3}`);

    const deduped = addRecentSearch(
      ["Filsafat", "Sastra"],
      "  filsafat  ",
    );
    expect(deduped).toEqual(["filsafat", "Sastra"]);

    expect(addRecentSearch(["Sastra"], "   ")).toEqual(["Sastra"]);
  });

  it("removes a term case-insensitively and safely parses malformed JSON", () => {
    expect(removeRecentSearch(["Filsafat", "Sastra"], "filsafat")).toEqual([
      "Sastra",
    ]);
    expect(parseRecentSearches("not-json")).toEqual([]);
    expect(parseRecentSearches(JSON.stringify(["  a ", "", 123, "A", "b"]))).toEqual([
      "a",
      "b",
    ]);
  });
});
