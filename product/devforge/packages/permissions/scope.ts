export const scopePath = '/services/devforge-scope';
export const WorkspaceScope = Symbol('DevForgeWorkspaceScope');
export interface WorkspaceScope { contains(root: string, uri: string): Promise<boolean> }
