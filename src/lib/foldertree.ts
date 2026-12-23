// src/lib/foldertree.ts
export interface FolderTreeNode {
  name: string;
  path: string;
  level: number;
  children: FolderTreeNode[];
}

export const buildFolderTree = (flatPaths: string[]): FolderTreeNode[] => {
  const root: FolderTreeNode = { name: '', path: '', level: -1, children: [] };
  const nodeMap = new Map<string, FolderTreeNode>();
  nodeMap.set('', root);
  const sortedPaths = [...flatPaths].sort((a, b) => a.localeCompare(b));
  for (const rawPath of sortedPaths) {
    const clean = rawPath.replace(/^\/+/, '').trim();
    if (!clean) continue;
    const segments = clean.split('/').filter(Boolean);
    let currentPath = '';
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      const parentPath = currentPath;
      currentPath = currentPath ? `${currentPath}/${segment}` : segment;
      if (!nodeMap.has(currentPath)) {
        const newNode: FolderTreeNode = { name: segment, path: currentPath, level: i, children: [] };
        nodeMap.set(currentPath, newNode);
        const parentNode = nodeMap.get(parentPath);
        if (parentNode) parentNode.children.push(newNode);
      }
    }
  }
  const sortRecursive = (nodes: FolderTreeNode[]) => {
    nodes.sort((a, b) => a.name.localeCompare(b.name));
    for (const node of nodes) sortRecursive(node.children);
  };
  sortRecursive(root.children);
  return root.children;
};
