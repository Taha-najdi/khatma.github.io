import { useEffect, useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';
import { cn } from '../../lib/format';
import { useI18n } from '../../i18n';
import { Button } from './Button';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** Prevent closing while a request is in flight. */
  busy?: boolean;
}

const SIZES = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl' } as const;

export function Modal({ open, onClose, title, description, children, footer, size = 'md', busy = false }: ModalProps) {
  const titleId = useId();
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose, busy]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center overflow-y-auto bg-black/45 p-0 backdrop-blur-[3px] animate-fade-in sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={cn(
          'card relative max-h-[92dvh] w-full overflow-y-auto rounded-b-none rounded-t-3xl p-5 shadow-lift animate-scale-in sm:rounded-3xl sm:p-6',
          SIZES[size]
        )}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label={t('common.close')}
          className="absolute end-4 top-4 rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-40"
        >
          <X className="h-5 w-5" />
        </button>
        {title && (
          <h2 id={titleId} className="pe-10 font-display text-2xl font-bold leading-snug text-ink">
            {title}
          </h2>
        )}
        {description && <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>}
        {children && <div className={cn(title ? 'mt-5' : 'mt-1')}>{children}</div>}
        {footer && <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

interface ConfirmProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary' | 'gold';
  busy?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel,
  cancelLabel,
  tone = 'danger',
  busy = false,
}: ConfirmProps) {
  const { t } = useI18n();
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {cancelLabel || t('common.cancel')}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : tone === 'gold' ? 'gold' : 'primary'}
            onClick={onConfirm}
            loading={busy}
          >
            {confirmLabel || t('common.confirm')}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-4">
        <span
          className={cn(
            'grid h-11 w-11 shrink-0 place-items-center rounded-2xl',
            tone === 'danger' ? 'bg-danger/10 text-danger' : tone === 'gold' ? 'bg-gold/15 text-gold' : 'bg-brand/10 text-brand'
          )}
        >
          <AlertTriangle className="h-5 w-5" />
        </span>
        <div>
          <h2 className="font-display text-xl font-bold leading-snug text-ink">{title}</h2>
          {body && <p className="mt-1.5 text-sm leading-relaxed text-muted">{body}</p>}
        </div>
      </div>
    </Modal>
  );
}
