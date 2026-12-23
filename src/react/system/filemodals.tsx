// src/react/system/filemodals.tsx
import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Loader2, AlertCircle } from 'lucide-react';
import type { MoveCopyTarget } from '@system/movecopymodal';

const sanitizeText = (text: string | undefined | null): string => {
  if (!text) return '';
  const element = document.createElement('div');
  element.textContent = text;
  return element.textContent || '';
};

export interface FileRenameModalProps {
  open: boolean;
  value: string;
  target: MoveCopyTarget;
  onChangeValue: (v: string) => void;
  onConfirm: () => void;
  onClose: () => void;
  loading: boolean;
}

export const FileRenameModal: React.FC<FileRenameModalProps> = ({
  open, value, target, onChangeValue, onConfirm, onClose, loading,
}) => {
  if (!target) return null;
  const isFolder = target._isFolder === true;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="cloudview-modal-overlay global-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={onClose}
        >
          <motion.div
            className="cloudview-modal global-modal"
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.17 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="cloudview-modal-title">
              Rename {isFolder ? 'folder' : 'file'}
            </h3>
            <p className="cloudview-modal-desc">
              Enter a new name for <strong>{sanitizeText(target.name)}</strong>
            </p>
            <input
              className="cloudview-modal-input"
              type="text"
              value={value}
              onChange={(e) => onChangeValue(e.target.value)}
              placeholder="New name"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') onConfirm();
                if (e.key === 'Escape') onClose();
              }}
            />
            <div className="cloudview-modal-actions">
              <button className="cloudview-modal-btn cloudview-modal-btn--cancel" onClick={onClose} disabled={loading}>
                Cancel
              </button>
              <button className="cloudview-modal-btn cloudview-modal-btn--confirm" onClick={onConfirm} disabled={loading || !value.trim()}>
                {loading ? <Loader2 className="spin" size={16} /> : 'Rename'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export interface FileDeleteModalProps {
  open: boolean;
  targets: MoveCopyTarget[];
  onConfirm: () => void;
  onClose: () => void;
  loading: boolean;
}

export const FileDeleteModal: React.FC<FileDeleteModalProps> = ({
  open, targets, onConfirm, onClose, loading,
}) => {
  const deleteTitle = targets.length === 1
    ? `Delete ${targets[0]?._isFolder ? 'folder' : 'file'}`
    : `Delete ${targets.length} items`;

  return (
    <AnimatePresence>
      {open && targets.length > 0 && (
        <motion.div
          className="cloudview-modal-overlay global-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={onClose}
        >
          <motion.div
            className="cloudview-modal cloudview-modal--danger global-modal"
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.17 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="cloudview-modal-danger-icon">
              <AlertCircle size={26} />
            </div>
            <h3 className="cloudview-modal-title">{deleteTitle}?</h3>
            <p className="cloudview-modal-desc">
              {targets.length === 1
                ? <>Delete <strong>{sanitizeText(targets[0]?.name || '')}</strong>{targets[0]?._isFolder ? ' and all files inside' : ''}? This cannot be undone.</>
                : <>Delete <strong>{targets.length} items</strong>? This cannot be undone.</>
              }
            </p>
            <div className="cloudview-modal-actions">
              <button className="cloudview-modal-btn cloudview-modal-btn--cancel" onClick={onClose} disabled={loading}>
                Cancel
              </button>
              <button className="cloudview-modal-btn cloudview-modal-btn--danger" onClick={onConfirm} disabled={loading}>
                {loading ? <Loader2 className="spin" size={16} /> : 'Delete'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export interface CreateFolderModalProps {
  open: boolean;
  value: string;
  currentPath?: string;
  onChangeValue: (v: string) => void;
  onConfirm: () => void;
  onClose: () => void;
  loading: boolean;
}

export const CreateFolderModal: React.FC<CreateFolderModalProps> = ({
  open, value, currentPath = '', onChangeValue, onConfirm, onClose, loading,
}) => {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="cloudview-modal-overlay global-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={onClose}
        >
          <motion.div
            className="cloudview-modal global-modal"
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.17 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="cloudview-modal-title">Create folder</h3>
            <p className="cloudview-modal-desc">
              {currentPath ? (
                <>Will be created inside <strong>/{currentPath}</strong></>
              ) : (
                <>Will be created at repository root</>
              )}
            </p>
            <input
              className="cloudview-modal-input"
              type="text"
              value={value}
              onChange={(e) => onChangeValue(e.target.value)}
              placeholder="Folder name"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') onConfirm();
                if (e.key === 'Escape') onClose();
              }}
            />
            <div className="cloudview-modal-actions">
              <button
                className="cloudview-modal-btn cloudview-modal-btn--cancel"
                onClick={onClose}
                disabled={loading}
              >
                Cancel
              </button>
              <button
                className="cloudview-modal-btn cloudview-modal-btn--confirm"
                onClick={onConfirm}
                disabled={loading || !value.trim()}
              >
                {loading ? <Loader2 className="spin" size={16} /> : 'Create'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

