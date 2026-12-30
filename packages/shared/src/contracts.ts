import type {
  AttachmentEntity,
  AttachmentStatus,
  AuthMode,
  IssueLinkType,
  IssueType,
  Methodology,
  OrgRole,
  Priority,
  ProjectRole,
  SprintState,
  StatusCategory,
} from './enums';

export interface ServiceHealthCheck {
  readonly status: 'up' | 'down';
  readonly message?: string;
}

export interface HealthResponse {
  readonly status: 'ok' | 'degraded';
  readonly timestamp: string;
  readonly authMode: AuthMode;
  readonly services: {
    readonly database: ServiceHealthCheck;
    readonly redis: ServiceHealthCheck;
  };
}

export interface OrgMembershipSummary {
  readonly orgId: string;
  readonly orgSlug: string;
  readonly orgName: string;
  readonly role: OrgRole;
}

export interface SessionUser {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly avatarUrl: string | null;
  readonly memberships: readonly OrgMembershipSummary[];
}

export interface DevLoginPayload {
  readonly email: string;
}

export interface DevUsersResponse {
  readonly authMode: AuthMode;
  readonly users: readonly SessionUser[];
}

export interface ProblemDetails {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
  readonly instance?: string;
}

export type ActionResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: string; readonly status?: number };

export interface OrganizationSummary {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly allowedDomains: readonly string[];
  readonly role: OrgRole;
  readonly memberCount: number;
  readonly projectCount: number;
  readonly createdAt: string;
}

export interface CreateOrganizationPayload {
  readonly name: string;
  readonly slug?: string;
  readonly allowedDomains?: readonly string[];
}

export interface UpdateOrganizationPayload {
  readonly name?: string;
  readonly allowedDomains?: readonly string[];
}

export interface OrgMemberRecord {
  readonly id: string;
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly avatarUrl: string | null;
  readonly role: OrgRole;
  readonly joinedAt: string;
}

export interface UpdateOrgMemberRolePayload {
  readonly role: OrgRole;
}

export interface InvitationSummary {
  readonly id: string;
  readonly orgId: string;
  readonly orgSlug: string;
  readonly orgName: string;
  readonly email: string;
  readonly role: OrgRole;
  readonly token: string;
  readonly expiresAt: string;
  readonly acceptedAt: string | null;
  readonly createdAt: string;
}

export interface CreateInvitationPayload {
  readonly email: string;
  readonly role: OrgRole;
}

export interface UserRef {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly avatarUrl: string | null;
}

export interface WorkflowStatusRecord {
  readonly id: string;
  readonly projectId: string;
  readonly name: string;
  readonly category: StatusCategory;
  readonly position: number;
  readonly wipLimit: number | null;
}

export interface UpdateWorkflowStatusInput {
  readonly id?: string;
  readonly name: string;
  readonly category: StatusCategory;
  readonly position: number;
  readonly wipLimit?: number | null;
}

export interface PutProjectStatusesPayload {
  readonly statuses: readonly UpdateWorkflowStatusInput[];
}

export interface ProjectMemberRecord {
  readonly id: string;
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly avatarUrl: string | null;
  readonly role: ProjectRole;
  readonly createdAt: string;
}

export interface UpsertProjectMemberPayload {
  readonly role: ProjectRole;
}

export interface ProjectSummary {
  readonly id: string;
  readonly orgId: string;
  readonly orgSlug: string;
  readonly key: string;
  readonly name: string;
  readonly description: string | null;
  readonly methodology: Methodology;
  readonly issueCounter: number;
  readonly lead: UserRef | null;
  readonly effectiveRole: ProjectRole;
  readonly archivedAt: string | null;
  readonly issueCount: number;
  readonly activeSprintId: string | null;
  readonly activeSprintName: string | null;
  readonly createdAt: string;
}

export interface ProjectDetail extends ProjectSummary {
  readonly statuses: readonly WorkflowStatusRecord[];
  readonly members: readonly ProjectMemberRecord[];
}

export interface CreateProjectPayload {
  readonly name: string;
  readonly key: string;
  readonly description?: string;
  readonly methodology?: Methodology;
  readonly leadId?: string;
}

export interface UpdateProjectPayload {
  readonly name?: string;
  readonly description?: string | null;
  readonly methodology?: Methodology;
  readonly leadId?: string | null;
  readonly archived?: boolean;
}

export interface SprintSummary {
  readonly id: string;
  readonly projectId: string;
  readonly name: string;
  readonly goal: string | null;
  readonly state: SprintState;
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly issueCount: number;
  readonly completedIssueCount: number;
  readonly totalStoryPoints: number;
  readonly completedStoryPoints: number;
  readonly createdAt: string;
}

export interface CreateSprintPayload {
  readonly name: string;
  readonly goal?: string;
  readonly startDate?: string;
  readonly endDate?: string;
}

export interface UpdateSprintPayload {
  readonly name?: string;
  readonly goal?: string | null;
  readonly startDate?: string | null;
  readonly endDate?: string | null;
}

export interface StartSprintPayload {
  readonly startDate?: string;
  readonly endDate?: string;
  readonly goal?: string;
}

export interface CompleteSprintPayload {
  readonly targetSprintId?: string | null;
}

export interface IssueParentRef {
  readonly id: string;
  readonly key: string;
  readonly number: number;
  readonly type: IssueType;
  readonly title: string;
}

export interface IssueSummary {
  readonly id: string;
  readonly projectId: string;
  readonly projectKey: string;
  readonly number: number;
  readonly key: string;
  readonly type: IssueType;
  readonly title: string;
  readonly statusId: string;
  readonly statusName: string;
  readonly statusCategory: StatusCategory;
  readonly priority: Priority;
  readonly assignee: UserRef | null;
  readonly reporter: UserRef;
  readonly parentId: string | null;
  readonly parent: IssueParentRef | null;
  readonly sprintId: string | null;
  readonly sprintName: string | null;
  readonly storyPoints: number | null;
  readonly dueDate: string | null;
  readonly rank: string;
  readonly childCount: number;
  readonly completedChildCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt: string | null;
}

export interface IssueLinkRecord {
  readonly id: string;
  readonly type: IssueLinkType;
  readonly direction: 'OUTGOING' | 'INCOMING';
  readonly relatedIssue: IssueParentRef & {
    readonly statusName: string;
    readonly statusCategory: StatusCategory;
    readonly priority: Priority;
  };
  readonly createdAt: string;
}

export interface IssueHistoryEntry {
  readonly id: string;
  readonly issueId: string;
  readonly actor: UserRef;
  readonly field: string;
  readonly fromValue: unknown;
  readonly toValue: unknown;
  readonly createdAt: string;
}

export interface AttachmentRecord {
  readonly id: string;
  readonly orgId: string;
  readonly entityType: AttachmentEntity;
  readonly entityId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly size: number;
  readonly status: AttachmentStatus;
  readonly uploadedBy: UserRef;
  readonly createdAt: string;
}

export interface PresignAttachmentPayload {
  readonly entityType: AttachmentEntity;
  readonly entityId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly size: number;
}

export interface PresignAttachmentResponse {
  readonly attachment: AttachmentRecord;
  readonly uploadUrl: string;
  readonly method: 'PUT';
  readonly headers: Readonly<Record<string, string>>;
  readonly expiresInSeconds: number;
}

export interface AttachmentDownloadResponse {
  readonly attachment: AttachmentRecord;
  readonly downloadUrl: string;
  readonly expiresInSeconds: number;
}

export interface LinkedPageRef {
  readonly id: string;
  readonly projectId: string;
  readonly title: string;
  readonly slug: string;
  readonly updatedAt: string;
}

export interface IssueDetail extends IssueSummary {
  readonly description: Record<string, unknown> | null;
  readonly ancestors: readonly IssueParentRef[];
  readonly children: readonly IssueSummary[];
  readonly links: readonly IssueLinkRecord[];
  readonly watchers: readonly UserRef[];
  readonly isWatching: boolean;
  readonly attachments: readonly AttachmentRecord[];
  readonly linkedPages: readonly LinkedPageRef[];
}

export interface CreateIssuePayload {
  readonly type: IssueType;
  readonly title: string;
  readonly description?: Record<string, unknown> | null;
  readonly statusId?: string;
  readonly priority?: Priority;
  readonly assigneeId?: string | null;
  readonly parentId?: string | null;
  readonly sprintId?: string | null;
  readonly storyPoints?: number | null;
  readonly dueDate?: string | null;
}

export interface UpdateIssuePayload {
  readonly type?: IssueType;
  readonly title?: string;
  readonly description?: Record<string, unknown> | null;
  readonly statusId?: string;
  readonly priority?: Priority;
  readonly assigneeId?: string | null;
  readonly parentId?: string | null;
  readonly sprintId?: string | null;
  readonly storyPoints?: number | null;
  readonly dueDate?: string | null;
}

export interface MoveIssuePayload {
  readonly statusId?: string;
  readonly sprintId?: string | null;
  readonly beforeRank?: string | null;
  readonly afterRank?: string | null;
}

export interface MoveIssueResult {
  readonly issue: IssueSummary;
  readonly wipExceeded: boolean;
}

export interface CreateIssueLinkPayload {
  readonly targetIssueId: string;
  readonly type: IssueLinkType;
}

export interface BoardResponse {
  readonly project: ProjectDetail;
  readonly activeSprint: SprintSummary | null;
  readonly statuses: readonly WorkflowStatusRecord[];
  readonly issues: readonly IssueSummary[];
  readonly epics: readonly IssueParentRef[];
}

export interface BacklogResponse {
  readonly project: ProjectDetail;
  readonly sprints: readonly SprintSummary[];
  readonly sprintIssues: Readonly<Record<string, readonly IssueSummary[]>>;
  readonly backlogIssues: readonly IssueSummary[];
}

export interface CommentRecord {
  readonly id: string;
  readonly issueId: string;
  readonly author: UserRef;
  readonly body: Record<string, unknown>;
  readonly mentionedUserIds: readonly string[];
  readonly attachments: readonly AttachmentRecord[];
  readonly editedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateCommentPayload {
  readonly body: Record<string, unknown>;
}

export interface UpdateCommentPayload {
  readonly body: Record<string, unknown>;
}

export interface PageSummary {
  readonly id: string;
  readonly projectId: string;
  readonly parentId: string | null;
  readonly title: string;
  readonly slug: string;
  readonly author: UserRef;
  readonly versionCount: number;
  readonly linkedIssueCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PageDetail extends PageSummary {
  readonly content: Record<string, unknown> | null;
  readonly currentVersion: number;
  readonly linkedIssues: readonly IssueSummary[];
  readonly attachments: readonly AttachmentRecord[];
}

export interface PageVersionRecord {
  readonly id: string;
  readonly pageId: string;
  readonly version: number;
  readonly title: string;
  readonly content: Record<string, unknown> | null;
  readonly author: UserRef;
  readonly createdAt: string;
}

export interface CreatePagePayload {
  readonly title: string;
  readonly slug?: string;
  readonly parentId?: string | null;
  readonly content?: Record<string, unknown> | null;
}

export interface UpdatePagePayload {
  readonly title?: string;
  readonly parentId?: string | null;
  readonly content?: Record<string, unknown> | null;
}

export interface LinkPageIssuePayload {
  readonly issueId: string;
}

export type RealtimeEventType =
  | 'issue.created'
  | 'issue.updated'
  | 'issue.moved'
  | 'issue.deleted'
  | 'comment.created'
  | 'comment.updated'
  | 'comment.deleted'
  | 'sprint.started'
  | 'sprint.completed'
  | 'notification.new';

export interface RealtimeEventMessage {
  readonly id: string;
  readonly type: RealtimeEventType;
  readonly orgId?: string;
  readonly projectId?: string;
  readonly issueId?: string;
  readonly userId?: string;
  readonly payload: Record<string, unknown>;
  readonly timestamp: string;
}

export interface NotificationRecord {
  readonly id: string;
  readonly userId: string;
  readonly type: string;
  readonly payload: Record<string, unknown>;
  readonly readAt: string | null;
  readonly createdAt: string;
}

export interface NotificationsListResponse {
  readonly unreadCount: number;
  readonly items: readonly NotificationRecord[];
}

export interface MarkNotificationsReadPayload {
  readonly ids?: readonly string[];
  readonly all?: boolean;
}

export interface SearchIssuesPayload {
  readonly orgSlug: string;
  readonly jql?: string;
  readonly text?: string;
  readonly limit?: number;
}

export interface SearchIssuesResponse {
  readonly items: readonly IssueSummary[];
  readonly total: number;
  readonly parsedJql: string | null;
}

export interface SavedFilterRecord {
  readonly id: string;
  readonly orgId: string;
  readonly owner: UserRef;
  readonly name: string;
  readonly jql: string;
  readonly isShared: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateSavedFilterPayload {
  readonly name: string;
  readonly jql: string;
  readonly isShared?: boolean;
}

export interface BurndownDataPoint {
  readonly date: string;
  readonly remainingPoints: number;
  readonly idealPoints: number;
  readonly remainingIssues: number;
}

export interface SprintBurndownReport {
  readonly sprint: SprintSummary;
  readonly points: readonly BurndownDataPoint[];
}

export interface VelocitySprintBar {
  readonly sprintId: string;
  readonly sprintName: string;
  readonly state: SprintState;
  readonly committedPoints: number;
  readonly completedPoints: number;
  readonly committedIssues: number;
  readonly completedIssues: number;
}

export interface ProjectVelocityReport {
  readonly projectId: string;
  readonly averageVelocity: number;
  readonly sprints: readonly VelocitySprintBar[];
}

export interface CfdDataPoint {
  readonly date: string;
  readonly todo: number;
  readonly inProgress: number;
  readonly done: number;
}

export interface ProjectCfdReport {
  readonly projectId: string;
  readonly days: number;
  readonly points: readonly CfdDataPoint[];
}

export interface HierarchyProgressItem {
  readonly id: string;
  readonly key: string;
  readonly type: IssueType;
  readonly title: string;
  readonly totalChildren: number;
  readonly completedChildren: number;
  readonly completionPct: number;
  readonly totalPoints: number;
  readonly completedPoints: number;
}

export interface CognitoProviderInfo {
  readonly authMode: AuthMode;
  readonly cognitoConfigured: boolean;
  readonly providers: readonly ('Google' | 'Microsoft' | 'Cognito')[];
}
