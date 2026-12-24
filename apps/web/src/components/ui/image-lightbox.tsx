import { useEffect, useRef } from "react";
import { X } from "lucide-react";

type ImageLightboxProps = {
  url: string;
  alt?: string;
  caption?: string | null;
  onClose: () => void;
};

export function ImageLightbox({
  url,
  alt = "Pratinjau gambar",
  caption,
  onClose,
}: ImageLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label={alt}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      className="m-auto max-h-[92dvh] max-w-[94vw] overflow-visible bg-transparent p-0 backdrop:bg-black/80"
    >
      <figure className="relative flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup pratinjau gambar"
          className="absolute -top-3 -right-3 z-10 inline-flex size-11 items-center justify-center rounded-full bg-black/85 text-white shadow-lg hover:bg-black cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
        <img
          src={url}
          alt={alt}
          className="block max-h-[82dvh] max-w-[90vw] rounded-2xl object-contain shadow-2xl"
        />
        {caption && (
          <figcaption className="max-w-xl rounded-lg bg-black/75 px-3.5 py-1.5 text-center text-xs leading-relaxed text-white/95">
            {caption}
          </figcaption>
        )}
      </figure>
    </dialog>
  );
}
