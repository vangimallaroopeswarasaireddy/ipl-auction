import React from "react";
import { Dialog, Button } from "glisse";

/**
 * Reusable confirmation dialog built on Glisse Liquid Glass Dialog.
 */
const ConfirmDialog = ({
  isOpen,
  title = "Are you sure?",
  description,
  detail,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
  loading = false,
}) => {
  const fullDescription = detail ? `${description || ""}${description ? " — " : ""}${detail}` : description;

  return (
    <Dialog
      open={Boolean(isOpen)}
      onOpenChange={(open) => {
        if (!open && !loading) onCancel?.();
      }}
      dismissible={!loading}
      title={title}
      description={fullDescription}
      actions={
        <>
          <Button
            autoFocus
            disabled={loading}
            onClick={() => !loading && onCancel?.()}
          >
            {cancelLabel}
          </Button>
          <Button
            destructive
            loading={loading}
            disabled={loading}
            onClick={() => !loading && onConfirm?.()}
          >
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
};

export default ConfirmDialog;
