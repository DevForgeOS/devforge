import { ContainerModule, injectable } from '@theia/core/shared/inversify';
import { ConnectionHandler, RpcConnectionHandler } from '@theia/core';
import type * as express from '@theia/core/shared/express';
import { MCPTheiaServerImpl } from '@theia/ai-mcp-server/lib/node/mcp-theia-server-impl.js';
import { allowedRequest, containsRealFile } from '../../permissions/node-policy.js';
import { scopePath, type WorkspaceScope } from '../../permissions/scope.js';

/** Secure the existing server by rebinding its implementation; no upstream fork. */
@injectable()
class LocalMcpServer extends MCPTheiaServerImpl {
  protected override setupHttpEndpoints(app: express.Application): void {
    app.use('/mcp', (req, res, next) => {
      if (!allowedRequest(process.env.DEVFORGE_MCP_TOKEN, req.headers.authorization, req.headers.origin, req.headers.host)) {
        res.status(403).json({ error: 'DevForge MCP access denied' });
        return;
      }
      next();
    });
    super.setupHttpEndpoints(app);
  }
}
export default new ContainerModule((bind, _unbind, _isBound, rebind) => {
  rebind(MCPTheiaServerImpl).to(LocalMcpServer).inSingletonScope();
  bind(ConnectionHandler).toDynamicValue(() => new RpcConnectionHandler<WorkspaceScope>(scopePath, () => ({ contains: containsRealFile }))).inSingletonScope();
});
