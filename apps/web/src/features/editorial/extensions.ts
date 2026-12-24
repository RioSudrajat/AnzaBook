import {
  Node,
  mergeAttributes,
  type CommandProps,
  type Editor,
  type Extensions,
} from "@tiptap/core";
import Highlight from "@tiptap/extension-highlight";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { ReactNodeViewRenderer } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  ARTICLE_CALLOUT_VARIANTS,
  ARTICLE_HIGHLIGHT_TOKENS,
  isAllowedEmbedUrl,
  isSafeArticleAudioUrl,
  isSafeArticleLinkUrl,
  type ArticleCalloutVariant,
} from "@starter/shared/article-content";
import {
  ArticleAudioNodeView,
  ArticleCalloutNodeView,
  ArticleEmbedNodeView,
  ArticleImageNodeView,
  ArticlePaywallNodeView,
} from "./article-node-views";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    articleImage: {
      insertArticleImage: (attrs: {
        src: string;
        alt?: string;
        caption?: string | null;
        width?: number;
        height?: number;
      }) => ReturnType;
    };
    articleCallout: {
      insertArticleCallout: (variant?: ArticleCalloutVariant) => ReturnType;
    };
    articleEmbed: {
      insertArticleEmbed: (attrs: {
        src: string;
        title?: string;
      }) => ReturnType;
    };
    articleAudio: {
      insertArticleAudio: (attrs: {
        src: string;
        title?: string;
        durationSec?: number | null;
        isNarration?: boolean;
        allowDownload?: boolean;
      }) => ReturnType;
    };
    articlePaywall: {
      insertArticlePaywall: () => ReturnType;
    };
  }
}

export function focusOrInsertParagraphAfterNode(
  editor: Editor,
  nodePos: number,
  nodeSize: number,
): boolean {
  const { state } = editor;
  const paragraphType = state.schema.nodes.paragraph;
  if (!paragraphType) return false;

  const afterPos = Math.min(nodePos + nodeSize, state.doc.content.size);
  const nextNode = state.doc.nodeAt(afterPos);

  if (nextNode && nextNode.type === paragraphType) {
    const ok = editor
      .chain()
      .setTextSelection(afterPos + 1)
      .scrollIntoView()
      .run();
    editor.view.focus();
    return ok;
  }

  const ok = editor
    .chain()
    .insertContentAt(afterPos, { type: "paragraph" })
    .setTextSelection(afterPos + 1)
    .scrollIntoView()
    .run();
  editor.view.focus();
  return ok;
}

const ArticleHighlight = Highlight.configure({ multicolor: true }).extend({
  addAttributes() {
    return {
      color: {
        default: "paper-yellow",
        parseHTML: (element) => {
          const token = element.getAttribute("data-highlight");
          return token &&
            (ARTICLE_HIGHLIGHT_TOKENS as readonly string[]).includes(token)
            ? token
            : "paper-yellow";
        },
        renderHTML: (attributes) => {
          const token =
            typeof attributes.color === "string" &&
            (ARTICLE_HIGHLIGHT_TOKENS as readonly string[]).includes(
              attributes.color,
            )
              ? attributes.color
              : "paper-yellow";
          return {
            "data-highlight": token,
          };
        },
      },
    };
  },
});

const ArticleImage = Image.configure({
  inline: false,
  allowBase64: false,
}).extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      caption: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-caption") || null,
        renderHTML: (attributes) =>
          attributes.caption ? { "data-caption": attributes.caption } : {},
      },
      width: {
        default: null,
        parseHTML: (element) => {
          const val = Number(element.getAttribute("width"));
          return Number.isFinite(val) && val > 0 ? val : null;
        },
      },
      height: {
        default: null,
        parseHTML: (element) => {
          const val = Number(element.getAttribute("height"));
          return Number.isFinite(val) && val > 0 ? val : null;
        },
      },
    };
  },
  addCommands() {
    return {
      ...this.parent?.(),
      insertArticleImage:
        (attrs) =>
        ({ state, chain }: CommandProps) => {
          const imageType = state.schema.nodes.image;
          const paragraphType = state.schema.nodes.paragraph;
          if (!imageType || !paragraphType) return false;

          const imageNode = {
            type: "image",
            attrs: {
              src: attrs.src,
              alt: attrs.alt ?? "",
              caption: attrs.caption ?? null,
              width: attrs.width ?? null,
              height: attrs.height ?? null,
            },
          };

          const { $from } = state.selection;
          // Replace an empty current paragraph with image + trailing writable paragraph.
          if (
            $from.parent.type === paragraphType &&
            $from.parent.content.size === 0 &&
            $from.depth === 1
          ) {
            const paraStart = $from.before(1);
            const paraEnd = $from.after(1);
            return chain()
              .insertContentAt({ from: paraStart, to: paraEnd }, [
                imageNode,
                { type: "paragraph" },
              ])
              .setTextSelection(paraStart + 2)
              .scrollIntoView()
              .run();
          }

          const insertPos =
            $from.depth >= 1
              ? Math.min($from.after(1), state.doc.content.size)
              : state.selection.to;
          return chain()
            .insertContentAt(insertPos, [imageNode, { type: "paragraph" }])
            .setTextSelection(insertPos + 2)
            .scrollIntoView()
            .run();
        },
    };
  },
  addKeyboardShortcuts() {
    const moveBelow = ({ editor }: { editor: Editor }) => {
      const { selection } = editor.state;
      if (
        "node" in selection &&
        selection.node &&
        (selection.node as { type?: { name?: string } }).type?.name === "image"
      ) {
        return focusOrInsertParagraphAfterNode(
          editor,
          selection.from,
          (selection.node as { nodeSize: number }).nodeSize,
        );
      }
      return false;
    };
    return {
      Enter: moveBelow,
      ArrowDown: moveBelow,
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(ArticleImageNodeView);
  },
});

export const ArticleCalloutNode = Node.create({
  name: "calloutBox",
  group: "block",
  content: "paragraph+",
  defining: true,

  addAttributes() {
    return {
      variant: {
        default: "note" satisfies ArticleCalloutVariant,
        parseHTML: (element) => {
          const v = element.getAttribute("data-variant");
          return v &&
            (ARTICLE_CALLOUT_VARIANTS as readonly string[]).includes(v)
            ? v
            : "note";
        },
        renderHTML: (attributes) => ({
          "data-variant": attributes.variant || "note",
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'aside[data-type="callout-box"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "aside",
      mergeAttributes(HTMLAttributes, { "data-type": "callout-box" }),
      0,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ArticleCalloutNodeView);
  },

  addCommands() {
    return {
      insertArticleCallout:
        (variant: ArticleCalloutVariant = "note") =>
        ({ chain }: CommandProps) =>
          chain()
            .insertContent({
              type: this.name,
              attrs: { variant },
              content: [{ type: "paragraph" }],
            })
            .run(),
    };
  },
});

export const ArticleEmbedNode = Node.create({
  name: "articleEmbed",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      src: { default: "" },
      title: { default: "Media tersemat" },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure[data-type="article-embed"]',
        getAttrs: (element) => {
          if (typeof element === "string") return false;
          const src = element.getAttribute("data-src")?.trim() ?? "";
          if (!isAllowedEmbedUrl(src)) return false;
          return {
            src,
            title: element.getAttribute("data-title") || "Media tersemat",
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "figure",
      mergeAttributes(HTMLAttributes, {
        "data-type": "article-embed",
        "data-src": HTMLAttributes.src || "",
        "data-title": HTMLAttributes.title || "Media tersemat",
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ArticleEmbedNodeView);
  },

  addCommands() {
    return {
      insertArticleEmbed:
        (attrs: { src: string; title?: string }) =>
        ({ chain }: CommandProps) => {
          if (!isAllowedEmbedUrl(attrs.src)) return false;
          return chain()
            .insertContent({
              type: this.name,
              attrs: {
                src: attrs.src,
                title: attrs.title?.trim() || "Media tersemat",
              },
            })
            .run();
        },
    };
  },
});

export const ArticleAudioNode = Node.create({
  name: "articleAudio",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      src: { default: "" },
      title: { default: "Audio Artikel" },
      durationSec: { default: null },
      isNarration: { default: false },
      allowDownload: { default: false },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure[data-type="article-audio"]',
        getAttrs: (element) => {
          if (typeof element === "string") return false;
          const src = element.getAttribute("data-src")?.trim() ?? "";
          if (!isSafeArticleAudioUrl(src)) return false;
          const rawDur = Number(element.getAttribute("data-duration"));
          return {
            src,
            title: element.getAttribute("data-title") || "Audio Artikel",
            durationSec:
              Number.isFinite(rawDur) && rawDur > 0 ? Math.round(rawDur) : null,
            isNarration: element.getAttribute("data-narration") === "true",
            allowDownload:
              element.getAttribute("data-allow-download") === "true",
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "figure",
      mergeAttributes(HTMLAttributes, {
        "data-type": "article-audio",
        "data-src": HTMLAttributes.src || "",
        "data-title": HTMLAttributes.title || "Audio Artikel",
        ...(HTMLAttributes.durationSec
          ? { "data-duration": String(HTMLAttributes.durationSec) }
          : {}),
        ...(HTMLAttributes.isNarration ? { "data-narration": "true" } : {}),
        ...(HTMLAttributes.allowDownload
          ? { "data-allow-download": "true" }
          : {}),
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ArticleAudioNodeView);
  },

  addCommands() {
    return {
      insertArticleAudio:
        (attrs) =>
        ({ state, chain }: CommandProps) => {
          if (!isSafeArticleAudioUrl(attrs.src)) return false;
          const { $from } = state.selection;
          const paragraphType = state.schema.nodes.paragraph;
          const audioNode = {
            type: this.name,
            attrs: {
              src: attrs.src,
              title: attrs.title?.trim() || "Audio Artikel",
              durationSec:
                typeof attrs.durationSec === "number" && attrs.durationSec > 0
                  ? Math.round(attrs.durationSec)
                  : null,
              isNarration: Boolean(attrs.isNarration),
              allowDownload: Boolean(attrs.allowDownload),
            },
          };
          if (
            paragraphType &&
            $from.parent.type === paragraphType &&
            $from.parent.content.size === 0 &&
            $from.depth === 1
          ) {
            const paraStart = $from.before(1);
            const paraEnd = $from.after(1);
            return chain()
              .insertContentAt({ from: paraStart, to: paraEnd }, [
                audioNode,
                { type: "paragraph" },
              ])
              .setTextSelection(paraStart + 2)
              .scrollIntoView()
              .run();
          }
          const insertPos =
            $from.depth >= 1
              ? Math.min($from.after(1), state.doc.content.size)
              : state.selection.to;
          return chain()
            .insertContentAt(insertPos, [audioNode, { type: "paragraph" }])
            .setTextSelection(insertPos + 2)
            .scrollIntoView()
            .run();
        },
    };
  },
});

export const ArticlePaywallNode = Node.create({
  name: "nakamaPaywall",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  parseHTML() {
    return [{ tag: 'div[data-type="nakama-paywall"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-type": "nakama-paywall" }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ArticlePaywallNodeView);
  },

  addCommands() {
    return {
      insertArticlePaywall:
        () =>
        ({ chain }: CommandProps) =>
          chain().insertContent({ type: this.name }).run(),
    };
  },
});

export function createArticleExtensions(options?: {
  canUsePaidTier?: boolean;
}): Extensions {
  const extensions: Extensions = [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      underline: false,
      trailingNode: {
        node: "paragraph",
        notAfter: ["paragraph"],
      },
      link: {
        openOnClick: false,
        autolink: true,
        protocols: ["https", "mailto"],
        validate: (href) => isSafeArticleLinkUrl(href),
      },
    }),
    ArticleImage,
    ArticleHighlight,
    Placeholder.configure({
      placeholder: "Mulai menulis gagasan, esai, atau catatan panjang Anda…",
    }),
    ArticleCalloutNode,
    ArticleEmbedNode,
    ArticleAudioNode,
  ];

  if (options?.canUsePaidTier) {
    extensions.push(ArticlePaywallNode);
  }

  return extensions;
}
