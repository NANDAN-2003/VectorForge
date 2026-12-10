import React, { useEffect } from 'react';

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div className="vf-modal-backdrop" onClick={onCancel} role="dialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="vf-modal vf-modal-sm" onClick={(e) => e.stopPropagation()}>
        <h2 id="confirm-title" className="vf-modal-title">{title}</h2>
        <p className="vf-modal-body">{message}</p>
        <div className="vf-modal-actions">
          <button type="button" className="vf-btn vf-btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={`vf-btn ${danger ? 'vf-btn-danger' : 'vf-btn-primary'}`}
            onClick={onConfirm}
            autoFocus
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
