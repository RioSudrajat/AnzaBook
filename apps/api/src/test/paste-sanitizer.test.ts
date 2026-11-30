import { describe, expect, it } from "vitest";
import { cleanPastedEditorialHtml } from "../../../web/src/features/reader/editor/paste-sanitizer";

describe("Editorial Paste Sanitizer (Google Docs / Word)", () => {
  it("strips Google Docs ink colors, fonts, background styles, and oversized data images while preserving semantic formatting", () => {
    const bigBase64 = `data:image/png;base64,${"A".repeat(160_000)}`;
    const googleDocsHtml = [
      '<meta charset="utf-8">',
      '<b style="font-weight:normal;" id="docs-internal-guid-123">',
      '<p dir="ltr" style="line-height:1.38;text-align:justify;margin-top:0pt;margin-bottom:0pt;">',
      '<span style="font-size:11pt;font-family:Arial,sans-serif;color:#202124;background-color:transparent;font-weight:400;">“Awan,” kata gadis itu.</span>',
      '<span style="color:rgb(32, 33, 36);font-weight:700;"> Penting!</span>',
      '<span style="color:#d93025;font-style:italic;"> Catatan merah.</span>',
      "</p>",
      '<p style="color:#000000;"><b style="font-weight:700;">Tebal asli</b> dan <em>miring</em></p>',
      `<p><img src="${bigBase64}" alt="Oversized" /><img src="https://example.com/ok.jpg" alt="Remote" /></p>`,
      "</b>",
    ].join("");

    const cleaned = cleanPastedEditorialHtml(googleDocsHtml);
    expect(cleaned).not.toContain("#202124");
    expect(cleaned).not.toContain("rgb(32, 33, 36)");
    expect(cleaned).not.toContain("#000000");
    expect(cleaned).not.toContain("Arial");
    expect(cleaned).not.toContain("background-color");
    expect(cleaned).not.toContain("docs-internal-guid");
    expect(cleaned).not.toContain(bigBase64);
    expect(cleaned).toContain("https://example.com/ok.jpg");
    expect(cleaned).toContain("text-align: justify");
    expect(cleaned).toContain("#d93025");
    expect(cleaned).toContain("Tebal asli");
    expect(cleaned).toContain("<em>miring</em>");
  });

  it("drops unsafe javascript URLs and event handler attributes from pasted HTML", () => {
    const dirty =
      '<p onclick="alert(1)"><a href="javascript:alert(1)">Klik</a> <a href="https://anzabook.id">Resmi</a></p>';
    const cleaned = cleanPastedEditorialHtml(dirty);
    expect(cleaned).not.toContain("onclick");
    expect(cleaned).not.toContain("javascript:");
    expect(cleaned).toContain("https://anzabook.id");
  });
});
