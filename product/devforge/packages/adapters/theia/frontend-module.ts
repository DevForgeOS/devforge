import { ContainerModule } from '@theia/core/shared/inversify';
import { MCPFrontendContribution } from '@theia/ai-mcp-server/lib/browser/mcp-frontend-contribution.js';
import { RemoteConnectionProvider, ServiceConnectionProvider } from '@theia/core/lib/browser/messaging/service-connection-provider';
import { WorkspaceScope, scopePath } from '../../permissions/scope.js';
import { TheiaContribution } from './theia-contribution.js';
import { FrontendApplicationContribution } from '@theia/core/lib/browser/frontend-application-contribution';
import { CommandContribution } from '@theia/core/lib/common/command';
import { ReviewSession } from '../../review/review-session.js';
import { ReviewView } from './review-widget.js';
import { InteractionContribution } from './interaction-contribution.js';

export default new ContainerModule(bind => {
  bind(InteractionContribution).toSelf().inSingletonScope();
  bind(CommandContribution).toService(InteractionContribution);
  bind(MCPFrontendContribution).toService(InteractionContribution);
  bind(ReviewSession).toConstantValue(new ReviewSession());
  bind(ReviewView).toSelf().inSingletonScope();
  bind(FrontendApplicationContribution).toService(ReviewView);
  bind(CommandContribution).toService(ReviewView);
  bind(WorkspaceScope).toDynamicValue(ctx => ctx.container.get<ServiceConnectionProvider>(RemoteConnectionProvider).createProxy<WorkspaceScope>(scopePath)).inSingletonScope();
  bind(TheiaContribution).toSelf().inSingletonScope();
  bind(MCPFrontendContribution).toService(TheiaContribution);
});
