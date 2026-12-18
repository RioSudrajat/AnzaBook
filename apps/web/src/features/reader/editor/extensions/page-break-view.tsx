import { useCallback, useEffect, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { computePageNumberAfterBreakAtPos } from "../page-limit";

export function PageBreakNodeView({ editor, getPos, selected }: NodeViewProps) {
  const computeUiState = useCallback(() => {
    const pos = typeof getPos === "function" ? getPos() : undefined;
    const pageNumber =
      typeof pos === "number"
        ? computePageNumberAfterBreakAtPos(editor.state.doc, pos)
        : 2;
    return {
      isEditable: editor.isEditable,
      pageNumber,
    };
  }, [editor, getPos]);

  const [uiState, setUiState] = useState(computeUiState);

  useEffect(() => {
    const sync = () => {
      const next = computeUiState();
      setUiState((prev) =>
        prev.isEditable === next.isEditable &&
        prev.pageNumber === next.pageNumber
          ? prev
          : next,
      );
    };

    queueMicrotask(sync);
    editor.on("transaction", sync);
    return () => {
      editor.off("transaction", sync);
    };
  }, [computeUiState, editor]);

  const { isEditable, pageNumber } = uiState;

  return (
    <NodeViewWrapper
      data-type="page-break"
      data-page-number={pageNumber}
      data-selected={isEditable && selected ? "true" : "false"}
      onClick={() => {
        if (!isEditable || typeof getPos !== "function") return;
        const pos = getPos();
        if (typeof pos === "number") {
          editor.chain().focus().setNodeSelection(pos).run();
        }
      }}
      className={`tiptap-page-break my-10 py-4 text-center flex items-center justify-center gap-4 text-current/40 w-full ${
        isEditable
          ? `cursor-pointer select-text ${selected ? "ProseMirror-selectednode" : ""}`
          : "cursor-default select-none"
      }`}
    >
      <div className="flex-1 max-w-20 h-px bg-current/25" />
      <div className="inline-flex items-center gap-2 px-2">
        <span className="text-xs tracking-[0.55em] opacity-70 text-current font-serif">
          ✦ ✦ ✦
        </span>
        {isEditable && (
          <span
            data-page-break-label="true"
            className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full border border-current/20 bg-muted/40 text-foreground/75"
          >
            Halaman {pageNumber}
          </span>
        )}
      </div>
      <div className="flex-1 max-w-20 h-px bg-current/25" />
    </NodeViewWrapper>
  );
}
