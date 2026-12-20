import React from 'react';
import { Dialog, Button } from 'glisse';

const DeleteConfirmModal = ({ deleteTarget, isDeleting, onConfirm, onCancel }) => {
  return (
    <Dialog
      open={Boolean(deleteTarget)}
      onOpenChange={(open) => {
        if (!open && !isDeleting) onCancel?.();
      }}
      dismissible={!isDeleting}
      title="Confirm Deletion"
      description={
        deleteTarget
          ? `Are you sure you want to permanently delete "${deleteTarget.title}"? This operation cannot be undone.`
          : ''
      }
      actions={
        <>
          <Button disabled={isDeleting} onClick={() => onCancel?.()}>
            Cancel
          </Button>
          <Button destructive loading={isDeleting} onClick={() => onConfirm?.()}>
            Delete
          </Button>
        </>
      }
    />
  );
};

export default DeleteConfirmModal;
