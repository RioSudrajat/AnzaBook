import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  CircleDot,
  Headphones,
  Loader2,
  Square,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { useUploadMediaAudio } from "@/features/social/hooks";
import { ApiError } from "@/lib/api/client";

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const ALLOWED_AUDIO_MIMES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/webm",
  "video/webm",
]);
const ALLOWED_AUDIO_EXT_REGEX = /\.(mp3|m4a|wav|ogg|webm)$/i;
const ACCEPT_AUDIO =
  "audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/ogg,audio/webm,.mp3,.m4a,.wav,.ogg,.webm";

export type AudioInsertResult = {
  src: string;
  title: string;
  durationSec: number | null;
  isNarration: boolean;
  allowDownload: boolean;
};

export type AudioInsertDialogProps = {
  isOpen: boolean;
  onClose: () => void;
  onInsert: (audio: AudioInsertResult) => boolean | void;
  defaultTitle?: string;
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function deriveAudioTitle(filename: string, fallback: string): string {
  const cleaned = filename
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .trim();
  return cleaned.slice(0, 140) || fallback;
}

function pickRecordingMime(): { mime: string; ext: string } {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof MediaRecorder.isTypeSupported !== "function"
  ) {
    return { mime: "audio/webm", ext: "webm" };
  }
  const candidates = [
    { mime: "audio/webm;codecs=opus", ext: "webm" },
    { mime: "audio/webm", ext: "webm" },
    { mime: "audio/ogg;codecs=opus", ext: "ogg" },
    { mime: "audio/ogg", ext: "ogg" },
    { mime: "audio/mp4", ext: "m4a" },
  ];
  return (
    candidates.find((c) => MediaRecorder.isTypeSupported(c.mime)) ?? {
      mime: "audio/webm",
      ext: "webm",
    }
  );
}

function extFromMime(mime: string, fallback: string): string {
  const base = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  if (base === "audio/ogg") return "ogg";
  if (base === "audio/mp4" || base === "audio/m4a" || base === "audio/x-m4a") {
    return "m4a";
  }
  if (base === "audio/wav" || base === "audio/x-wav") return "wav";
  if (base === "audio/mpeg" || base === "audio/mp3") return "mp3";
  if (base === "audio/webm" || base === "video/webm") return "webm";
  return fallback;
}

function isSupportedAudioFile(file: File): boolean {
  const baseMime = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if (ALLOWED_AUDIO_MIMES.has(baseMime)) return true;
  return ALLOWED_AUDIO_EXT_REGEX.test(file.name);
}

function getRecorderErrorMessage(err: unknown): string {
  const name = err instanceof Error ? err.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Izin mikrofon ditolak. Izinkan akses mikrofon di browser atau unggah file audio dari perangkat.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "Mikrofon tidak ditemukan di perangkat ini. Unggah file audio sebagai gantinya.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Mikrofon sedang digunakan aplikasi lain. Tutup aplikasi tersebut atau unggah file audio.";
  }
  return "Perekaman audio gagal dimulai. Coba lagi atau unggah file audio.";
}

export function AudioInsertDialog({
  isOpen,
  onClose,
  onInsert,
  defaultTitle = "Audio Tulisan",
}: AudioInsertDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordingStartRef = useRef<number>(0);
  const discardRecordingRef = useRef(false);

  const titleId = useId();
  const narrationLabelId = useId();
  const narrationDescId = useId();
  const downloadLabelId = useId();
  const downloadDescId = useId();

  const uploadAudioMutation = useUploadMediaAudio();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [audioTitle, setAudioTitle] = useState(defaultTitle);
  const [durationSec, setDurationSec] = useState<number | null>(null);
  const [fromRecording, setFromRecording] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isNarration, setIsNarration] = useState(false);
  const [allowDownload, setAllowDownload] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopRecordingTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopStreamTracks = useCallback(() => {
    const stream = mediaStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const cancelActiveRecording = useCallback(() => {
    discardRecordingRef.current = true;
    stopRecordingTimer();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // Ignore already-stopped recorder state during teardown.
      }
    }
    mediaRecorderRef.current = null;
    stopStreamTracks();
    setIsRecording(false);
    setRecordingSeconds(0);
  }, [stopRecordingTimer, stopStreamTracks]);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      cancelActiveRecording();
    };
  }, [cancelActiveRecording]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const resetDialogState = () => {
    cancelActiveRecording();
    setSelectedFile(null);
    setPreviewUrl(null);
    setAudioTitle(defaultTitle);
    setDurationSec(null);
    setFromRecording(false);
    setIsDragging(false);
    setIsNarration(false);
    setAllowDownload(false);
    setError(null);
  };

  const handleClose = () => {
    if (uploadAudioMutation.isPending) return;
    resetDialogState();
    onClose();
  };

  const acceptFile = (file: File, recorded = false, knownDuration?: number) => {
    setError(null);
    if (file.size === 0) {
      setError("File audio kosong. Pilih file lain atau rekam ulang.");
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      setError("Ukuran audio maksimal 25 MB.");
      return;
    }
    if (!isSupportedAudioFile(file)) {
      setError("Format audio harus MP3, M4A, WAV, OGG, atau WEBM.");
      return;
    }

    const nextUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(nextUrl);
    setFromRecording(recorded);
    setAudioTitle(
      recorded ? "Rekaman Audio" : deriveAudioTitle(file.name, defaultTitle),
    );
    setDurationSec(
      typeof knownDuration === "number" && knownDuration > 0
        ? Math.round(knownDuration)
        : null,
    );
  };

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) {
      acceptFile(file, false);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      acceptFile(file, false);
    }
  };

  const handleStartRecording = async () => {
    setError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError(
        "Browser ini belum mendukung perekaman audio langsung. Unggah file audio dari perangkat.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chosen = pickRecordingMime();
      const recorder = MediaRecorder.isTypeSupported(chosen.mime)
        ? new MediaRecorder(stream, { mimeType: chosen.mime })
        : new MediaRecorder(stream);

      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      recordedChunksRef.current = [];
      discardRecordingRef.current = false;
      recordingStartRef.current = Date.now();
      setRecordingSeconds(0);
      setIsRecording(true);

      recorder.ondataavailable = (evt) => {
        if (evt.data.size > 0) {
          recordedChunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = () => {
        const elapsed = Math.max(
          1,
          Math.round((Date.now() - recordingStartRef.current) / 1000),
        );
        stopRecordingTimer();
        stopStreamTracks();
        mediaRecorderRef.current = null;
        setIsRecording(false);

        if (discardRecordingRef.current) {
          recordedChunksRef.current = [];
          return;
        }

        const effectiveMime = recorder.mimeType || chosen.mime;
        const baseMime = effectiveMime.split(";")[0]?.trim() || chosen.mime;
        const ext = extFromMime(baseMime, chosen.ext);
        const blob = new Blob(recordedChunksRef.current, { type: baseMime });
        recordedChunksRef.current = [];

        const file = new File([blob], `rekaman-${Date.now()}.${ext}`, {
          type: baseMime,
        });
        acceptFile(file, true, elapsed);
      };

      recorder.start(250);
      timerRef.current = window.setInterval(() => {
        const secs = Math.floor(
          (Date.now() - recordingStartRef.current) / 1000,
        );
        setRecordingSeconds(secs);
      }, 250);
    } catch (err) {
      stopStreamTracks();
      setIsRecording(false);
      setError(getRecorderErrorMessage(err));
    }
  };

  const handleStopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") {
      cancelActiveRecording();
      return;
    }
    discardRecordingRef.current = false;
    recorder.stop();
  };

  const handleClearFile = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    setAudioTitle(defaultTitle);
    setDurationSec(null);
    setFromRecording(false);
    setError(null);
  };

  const handleSubmit = async () => {
    if (!selectedFile || isRecording || uploadAudioMutation.isPending) return;
    setError(null);
    try {
      const uploaded = await uploadAudioMutation.mutateAsync(selectedFile);
      const inserted = onInsert({
        src: uploaded.url,
        title: audioTitle.trim().slice(0, 180) || defaultTitle,
        durationSec,
        isNarration,
        allowDownload,
      });
      if (inserted === false) {
        setError("Audio gagal disisipkan ke editor. Coba lagi.");
        return;
      }
      resetDialogState();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Gagal mengunggah audio. Gunakan MP3, M4A, WAV, OGG, atau WEBM.",
      );
    }
  };

  const fileExtLabel = selectedFile
    ? (selectedFile.name.split(".").pop()?.toUpperCase() ?? "AUDIO")
    : "";

  return (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      {...({ closedby: "any" } as Record<string, string>)}
      data-lenis-prevent=""
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (uploadAudioMutation.isPending) {
          event.preventDefault();
        }
      }}
      onClose={handleClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          handleClose();
        }
      }}
      className="m-auto w-[min(430px,calc(100vw-24px))] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-5 sm:p-6 text-[var(--color-ink)] shadow-lift outline-none backdrop:bg-black/50 backdrop:backdrop-blur-xs"
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id={titleId}
          className="font-serif text-lg font-semibold tracking-tight text-foreground"
        >
          Tambah Audio
        </h2>
        <button
          type="button"
          onClick={handleClose}
          disabled={uploadAudioMutation.isPending}
          aria-label="Tutup dialog tambah audio"
          className="-mr-2 inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPT_AUDIO}
        onChange={handleFileInput}
        className="hidden"
        aria-label="Pilih file audio"
      />

      <div className="mt-4 space-y-4">
        <div
          className={`rounded-xl border p-4 sm:p-5 transition-colors ${
            isDragging
              ? "border-dashed border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)]/60"
          }`}
        >
          {isRecording ? (
            <div className="flex flex-col items-center gap-3 py-3 text-center">
              <div className="inline-flex items-center gap-2 rounded-full bg-[var(--color-error-soft)] px-3 py-1 text-xs font-semibold text-[var(--color-error)]">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full bg-[var(--color-error)] animate-pulse motion-reduce:animate-none"
                />
                <span>Merekam audio</span>
              </div>
              <p className="font-mono text-2xl font-semibold tabular-nums text-foreground">
                {formatDuration(recordingSeconds)}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={handleStopRecording}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--color-error)] px-4 text-xs font-semibold text-white hover:brightness-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Square
                    className="size-3.5 fill-current"
                    aria-hidden="true"
                  />
                  <span>Hentikan rekaman</span>
                </button>
                <button
                  type="button"
                  onClick={cancelActiveRecording}
                  className="inline-flex min-h-11 items-center rounded-lg px-3 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                >
                  Batalkan
                </button>
              </div>
            </div>
          ) : selectedFile && previewUrl ? (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--color-accent-soft)] text-[var(--color-accent-text)]">
                    <Headphones className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <input
                      type="text"
                      value={audioTitle}
                      onChange={(e) => setAudioTitle(e.target.value)}
                      maxLength={180}
                      placeholder="Judul audio…"
                      aria-label="Judul audio"
                      className="w-full rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold text-foreground outline-none hover:border-[var(--color-rule)] focus:border-[var(--color-focus)] focus:bg-[var(--color-paper)]"
                    />
                    <p className="px-1 font-mono text-[11px] tabular-nums text-muted-foreground">
                      {fromRecording ? "Rekaman" : fileExtLabel} ·{" "}
                      {formatBytes(selectedFile.size)}
                      {durationSec !== null
                        ? ` · ${formatDuration(durationSec)}`
                        : ""}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClearFile}
                  disabled={uploadAudioMutation.isPending}
                  aria-label="Hapus audio terpilih"
                  className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-[var(--color-error)] disabled:opacity-40 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
              <audio
                controls
                preload="metadata"
                src={previewUrl}
                onLoadedMetadata={(e) => {
                  const dur = e.currentTarget.duration;
                  if (Number.isFinite(dur) && dur > 0) {
                    setDurationSec(Math.round(dur));
                  }
                }}
                className="h-10 w-full"
              />
            </div>
          ) : (
            <div className="flex flex-col items-center text-center">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className="flex w-full flex-col items-center gap-2 rounded-lg px-2 py-3 text-center transition-colors hover:bg-[var(--color-paper)]/70 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
              >
                <UploadCloud
                  className="size-6 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="max-w-[26ch] text-balance text-sm font-medium text-foreground">
                  Tarik &amp; lepas file audio di sini atau klik untuk memilih
                </span>
                <span className="text-xs text-muted-foreground">
                  MP3, M4A, WAV, OGG, WEBM · Maks 25 MB
                </span>
              </button>

              <div className="my-3 flex w-full items-center gap-3">
                <span
                  aria-hidden="true"
                  className="h-px flex-1 bg-[var(--color-rule)]"
                />
                <span className="text-[11px] font-medium tracking-wider text-muted-foreground">
                  ATAU
                </span>
                <span
                  aria-hidden="true"
                  className="h-px flex-1 bg-[var(--color-rule)]"
                />
              </div>

              <button
                type="button"
                onClick={() => void handleStartRecording()}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--color-error)]/20 bg-[var(--color-error-soft)] px-4 text-xs font-semibold text-[var(--color-error)] transition-opacity hover:opacity-90 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
              >
                <CircleDot className="size-4" aria-hidden="true" />
                <span>Rekam audio</span>
              </button>
            </div>
          )}
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-[var(--color-error)]/25 bg-[var(--color-error-soft)] px-3 py-2 text-xs font-medium text-[var(--color-error)]"
          >
            {error}
          </p>
        )}

        <div className="divide-y divide-[var(--color-rule)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)]">
          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="min-w-0">
              <p
                id={narrationLabelId}
                className="text-sm font-medium text-foreground"
              >
                Ini adalah narasi tulisan
              </p>
              <p
                id={narrationDescId}
                className="mt-0.5 text-xs leading-relaxed text-muted-foreground"
              >
                Pembaca melihat tombol putar opsional di bagian atas tulisan.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isNarration}
              aria-labelledby={narrationLabelId}
              aria-describedby={narrationDescId}
              onClick={() => setIsNarration((prev) => !prev)}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-end cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring rounded-full"
            >
              <span
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors motion-reduce:transition-none ${
                  isNarration
                    ? "bg-[var(--color-accent)]"
                    : "bg-[var(--color-paper-3)] border border-[var(--color-rule)]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block size-5 rounded-full bg-white shadow-xs transition-transform motion-reduce:transition-none ${
                    isNarration ? "translate-x-5" : "translate-x-0.5"
                  }`}
                />
              </span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="min-w-0">
              <p
                id={downloadLabelId}
                className="text-sm font-medium text-foreground"
              >
                Sertakan tombol unduh di web
              </p>
              <p
                id={downloadDescId}
                className="mt-0.5 text-xs leading-relaxed text-muted-foreground"
              >
                Hanya berlaku untuk pemutar audio yang disematkan.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={allowDownload}
              aria-labelledby={downloadLabelId}
              aria-describedby={downloadDescId}
              onClick={() => setAllowDownload((prev) => !prev)}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-end cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring rounded-full"
            >
              <span
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors motion-reduce:transition-none ${
                  allowDownload
                    ? "bg-[var(--color-accent)]"
                    : "bg-[var(--color-paper-3)] border border-[var(--color-rule)]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block size-5 rounded-full bg-white shadow-xs transition-transform motion-reduce:transition-none ${
                    allowDownload ? "translate-x-5" : "translate-x-0.5"
                  }`}
                />
              </span>
            </button>
          </div>
        </div>
      </div>

      <div className="mt-5 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={handleClose}
          disabled={uploadAudioMutation.isPending}
          className="inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-40 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
        >
          Batal
        </button>
        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={
            !selectedFile || isRecording || uploadAudioMutation.isPending
          }
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--color-accent)] px-5 text-sm font-semibold text-[var(--color-accent-ink)] transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:bg-[var(--color-paper-3)] disabled:text-muted-foreground disabled:hover:opacity-100 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
        >
          {uploadAudioMutation.isPending && (
            <Loader2
              className="size-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          )}
          <span>
            {uploadAudioMutation.isPending ? "Mengunggah…" : "Sisipkan"}
          </span>
        </button>
      </div>
    </dialog>
  );
}
