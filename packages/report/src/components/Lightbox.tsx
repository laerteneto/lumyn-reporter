import { useEffect } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../i18n';

export function Lightbox({ src, caption, onClose }: { src: string; caption?: string; onClose: () => void }) {
  const { t } = useI18n();
  useEffect(() => {
    // Heard before the shortcuts of the report and stopped here: Escape closes the image, not the test behind it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-slate-950/85 p-6 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <button
        className="absolute top-4 right-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
        onClick={onClose}
        aria-label={t.close}
      >
        <X className="size-5" />
      </button>
      <img
        src={src}
        alt={caption}
        className="max-h-[85vh] max-w-full rounded-lg shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      />
      {caption && <p className="text-sm text-slate-300">{caption}</p>}
    </div>
  );
}
