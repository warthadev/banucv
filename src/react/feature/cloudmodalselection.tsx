// src/react/feature/cloudmodalselection.tsx
import React from 'react';
import { MoveCopyModal, SAME_ACCOUNT_ID } from '@system/movecopymodal';
import type { MoveCopyAccount, MoveCopyRepo, MoveCopyTarget } from '@system/movecopymodal';
import { FileRenameModal, FileDeleteModal, CreateFolderModal } from '@system/filemodals';

export { SAME_ACCOUNT_ID };
export type { MoveCopyAccount, MoveCopyRepo };

interface CloudModalSelectionProps {
  renameOpen: boolean;
  renameValue: string;
  renameTarget: MoveCopyTarget;
  setRenameValue: (v: string) => void;
  onRenameConfirm: () => void;
  onRenameClose: () => void;

  deleteOpen: boolean;
  deleteTargets: MoveCopyTarget[];
  onDeleteConfirm: () => void;
  onDeleteClose: () => void;

  createFolderOpen: boolean;
  createFolderValue: string;
  createFolderCurrentPath: string;
  setCreateFolderValue: (v: string) => void;
  onCreateFolderConfirm: () => void;
  onCreateFolderClose: () => void;

  moveCopyOpen: boolean;
  moveCopyTargets: MoveCopyTarget[];
  moveCopySourceAccountId: string | null;
  moveCopySourceAccountLabel: string;
  moveCopySourceRepoId: string;
  moveCopySourceRepoType: 'dataset' | 'model' | 'space';
  moveCopyAccounts: MoveCopyAccount[];
  moveCopyReposByAccount: Record<string, MoveCopyRepo[]>;
  moveCopyReposLoading: boolean;
  moveCopyReposError: string | null;
  onMoveCopyFetchRepos: (accountId: string) => void;
  moveCopyDestFoldersByRepo: Record<string, { label: string; path: string }[]>;
  moveCopyDestFoldersLoading: boolean;
  moveCopyDestFoldersError: string | null;
  onMoveCopyFetchDestFolders: (accountId: string, repoId: string) => void;
  moveCopyDisabledPaths?: string[];
  onMoveCopyConfirm: (params: {
    dstAccountId: string;
    dstRepoId: string;
    dstRepoType: 'dataset' | 'model' | 'space';
    dstPathPrefix: string;
  }) => void;
  onMoveCopyClose: () => void;
  moveCopyMode?: 'move' | 'copy';
  isPublicSource?: boolean;

  loading: boolean;
}

const CloudModalSelection: React.FC<CloudModalSelectionProps> = (props) => {
  return (
    <>
      <FileRenameModal
        open={props.renameOpen}
        value={props.renameValue}
        target={props.renameTarget}
        onChangeValue={props.setRenameValue}
        onConfirm={props.onRenameConfirm}
        onClose={props.onRenameClose}
        loading={props.loading}
      />
      <FileDeleteModal
        open={props.deleteOpen}
        targets={props.deleteTargets}
        onConfirm={props.onDeleteConfirm}
        onClose={props.onDeleteClose}
        loading={props.loading}
      />
      <CreateFolderModal
        open={props.createFolderOpen}
        value={props.createFolderValue}
        currentPath={props.createFolderCurrentPath}
        onChangeValue={props.setCreateFolderValue}
        onConfirm={props.onCreateFolderConfirm}
        onClose={props.onCreateFolderClose}
        loading={props.loading}
      />
      {props.moveCopyOpen && (
      <MoveCopyModal
        key={`${props.moveCopySourceAccountId || ''}:${props.moveCopySourceRepoId}:${props.moveCopySourceRepoType}:${props.isPublicSource ? 'public' : 'private'}`}
        open={props.moveCopyOpen}
        targets={props.moveCopyTargets}
        sourceAccountId={props.moveCopySourceAccountId}
        sourceAccountLabel={props.moveCopySourceAccountLabel}
        sourceRepoId={props.moveCopySourceRepoId}
        sourceRepoType={props.moveCopySourceRepoType}
        accounts={props.moveCopyAccounts}
        reposByAccount={props.moveCopyReposByAccount}
        reposLoading={props.moveCopyReposLoading}
        reposError={props.moveCopyReposError}
        fetchReposForAccount={props.onMoveCopyFetchRepos}
        destFoldersByRepo={props.moveCopyDestFoldersByRepo}
        destFoldersLoading={props.moveCopyDestFoldersLoading}
        destFoldersError={props.moveCopyDestFoldersError}
        fetchDestFolders={props.onMoveCopyFetchDestFolders}
        disabledPaths={props.moveCopyDisabledPaths || []}
        onConfirm={props.onMoveCopyConfirm}
        onClose={props.onMoveCopyClose}
        mode={props.moveCopyMode || 'move'}
        loading={props.loading}
        isPublicSource={props.isPublicSource || false}
      />
      )}
    </>
  );
};

export default CloudModalSelection;
