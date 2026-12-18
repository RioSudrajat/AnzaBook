import { useState, useSyncExternalStore } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import type { PublishSessionPostInput } from "@starter/shared/validators/social";
import { useTogglePostSession } from "@/features/social/hooks";
import {
  clearPendingPostReadingSummary,
  getPendingPostReadingSummary,
  subscribePostReadingSummary,
  updatePendingPostReadingState,
} from "@/features/reader/post-reading-handoff";
import { PostReadingExitSheet } from "@/features/reader/components/post-reading-exit-sheet";
import { FlexReadingDialog } from "@/features/share/components/flex-reading-dialog";

/**
 * Renders the post-reading session summary sheet ONLY after the user has navigated
 * completely out of the e-reader (`/read/*`), so exiting never blocks on network latency
 * or overlays the reading canvas.
 */
export function GlobalPostReadingHost() {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const navigate = useNavigate();
  const togglePostSessionMutation = useTogglePostSession();

  const handoff = useSyncExternalStore(
    subscribePostReadingSummary,
    getPendingPostReadingSummary,
    () => null,
  );
  const [composerForHandoffId, setComposerForHandoffId] = useState<
    string | null
  >(null);
  const [postError, setPostError] = useState<string | null>(null);
  const isComposerOpen =
    Boolean(handoff) && composerForHandoffId === handoff?.id;

  const isInsideReader = pathname.startsWith("/read");
  if (!handoff || isInsideReader) {
    return null;
  }

  const isPosted = Boolean(handoff.createdSession?.isPosted);

  const handleCloseSheet = () => {
    setComposerForHandoffId(null);
    setPostError(null);
    clearPendingPostReadingSummary(handoff.id);
  };

  const handleResumeReading = (chapterNumber?: number) => {
    const targetSlug = handoff.bookSlug;
    setComposerForHandoffId(null);
    setPostError(null);
    clearPendingPostReadingSummary(handoff.id);
    void navigate({
      to: "/read/$slug",
      params: { slug: targetSlug },
      search: chapterNumber !== undefined ? { chapter: chapterNumber } : {},
    });
  };

  const handlePublishSession = async (input: PublishSessionPostInput) => {
    const sessionId = handoff.createdSession?.id ?? handoff.summary.sessionId;
    if (!sessionId) return;
    setPostError(null);
    try {
      const updated = await togglePostSessionMutation.mutateAsync({
        sessionId,
        ...input,
      });
      updatePendingPostReadingState(handoff.id, {
        createdSession: handoff.createdSession
          ? {
              ...handoff.createdSession,
              isPosted: updated.isPosted,
              title: updated.title,
              note: updated.note,
              postConfig: updated.postConfig,
            }
          : null,
      });
    } catch (err) {
      setPostError(
        err instanceof Error
          ? err.message
          : "Gagal membagikan sesi ke linimasa. Coba lagi.",
      );
    }
  };

  return (
    <>
      <PostReadingExitSheet
        isOpen={!isComposerOpen}
        theme={handoff.theme}
        summary={handoff.summary}
        isPosted={isPosted}
        isSubmittingPost={togglePostSessionMutation.isPending}
        postError={postError}
        isSavingBackground={handoff.isSaving}
        saveError={handoff.saveError}
        nextChapter={handoff.nextChapter ?? undefined}
        onSkipAndExit={handleCloseSheet}
        onResumeReading={() => handleResumeReading()}
        onContinueNextChapter={(chapterNum) => handleResumeReading(chapterNum)}
        onPublishSession={handlePublishSession}
        onOpenExternalComposer={() => setComposerForHandoffId(handoff.id)}
      />

      <FlexReadingDialog
        isOpen={isComposerOpen}
        theme={handoff.theme}
        onClose={() => setComposerForHandoffId(null)}
        session={handoff.createdSession}
        bookTitle={handoff.bookTitle}
        bookAuthor={handoff.bookAuthor}
        bookSlug={handoff.bookSlug}
        bookCoverUrl={handoff.bookCoverUrl}
        bookCoverColor={handoff.bookCoverColor}
        userName={handoff.readerName}
        onPublishedChange={(result) => {
          updatePendingPostReadingState(handoff.id, {
            createdSession: handoff.createdSession
              ? {
                  ...handoff.createdSession,
                  isPosted: result.isPosted,
                  title: result.title,
                  note: result.note,
                  postConfig: result.postConfig,
                }
              : null,
          });
        }}
      />
    </>
  );
}
