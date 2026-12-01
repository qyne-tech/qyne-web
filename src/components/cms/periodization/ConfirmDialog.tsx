import { useState } from 'react';
import { ErrorBanner } from './FormBits';
import { Button } from '../../primitives/Button';
import { useModalDialog } from '../../../hooks/useModalDialog';

/**
 * Asks before something that cannot be undone, in the CMS's own dialog. The
 * action runs here so a refusal (in use, changed since) shows in the dialog
 * instead of closing it.
 */
export function ConfirmDialog({
  eyebrow,
  title,
  body,
  confirmLabel,
  onConfirm,
  onClose,
  onDone,
}: {
  eyebrow: string;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
  /** After the action succeeded. */
  onDone: () => void;
}) {
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string>();
  const dialogRef = useModalDialog(() => {
    if (!isWorking) onClose();
  });

  const confirm = async () => {
    setIsWorking(true);
    setError(undefined);
    try {
      await onConfirm();
      onDone();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'It could not be done.');
      setIsWorking(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="confirm-dialog-title"
      className="m-auto w-[min(480px,calc(100vw-2rem))] rounded-xl border border-border bg-surface p-7 text-ink shadow-raised backdrop:bg-bg/75 backdrop:backdrop-blur-sm"
    >
      <span className="inline-flex items-center gap-2.5">
        <span aria-hidden className="h-px w-7 bg-danger" />
        <span className="label text-danger">{eyebrow}</span>
      </span>
      <h2 id="confirm-dialog-title" className="mt-3.5 text-[22px] leading-[1.25] font-medium">
        {title}
      </h2>
      <p className="mt-3 text-sm text-muted">{body}</p>
      {error && (
        <div className="mt-4">
          <ErrorBanner message={error} />
        </div>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={isWorking}>
          Cancel
        </Button>
        <Button onClick={() => void confirm()} disabled={isWorking} className="bg-danger text-bg hover:bg-danger/85">
          {isWorking ? 'Working…' : confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
