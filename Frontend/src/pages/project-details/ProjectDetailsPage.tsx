import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Flag,
  ListTodo,
  Mail,
  MessageSquare,
  Plus,
  Pencil,
  ShieldCheck,
  Trash2,
  X,
  Users,
  UserPlus,
} from "lucide-react";
import {
  Avatar,
  type Project,
  type ProjectFeature,
  type ProjectTeam,
  type ProjectTask,
} from "../projects/Projects";
import { formatDate, statusLabel } from "../projects/projectUtils";
import "../projects/Projects.css";
import TaskWorkflowActions, { type TaskWorkflowAction } from "../../components/TaskWorkflowActions";
import TeamProgressPanel from "./TeamProgressPanel";

interface ProjectWorkspaceActivity {
  id: string;
  action: string;
  createdAt: string;
  actor: { name: string } | null;
  project: { id: string; name: string };
}

interface ProjectJourneyEvent {
  id: string;
  createdAt: string;
  actor: { id: string; name: string; avatarUrl: string | null } | null;
  metadata: {
    taskTitle?: string | null;
    featureName?: string | null;
    milestoneName?: string | null;
  } | null;
}

interface ProjectDetailsPageProps {
  project: Project;
  tasks: ProjectTask[];
  features: ProjectFeature[];
  currentUserId: string;
  canCreateTask: boolean;
  canManageFeatures: boolean;
  activities: ProjectWorkspaceActivity[];
  journeyEvents: ProjectJourneyEvent[];
  teams: ProjectTeam[];
  teamsLoading: boolean;
  teamsError: string;
  canManageTeams: boolean;
  onRefreshTeams: () => Promise<void>;
  unreadNotifications: number;
  pendingInvitations: number;
  onBackToProjects: () => void;
  onCreateTask: () => void;
  onOpenActivity: () => void;
  onOpenNotifications: () => void;
  onOpenInvitations: () => void;
  onInviteMember: () => void;
  onOpenTaskDiscussion: (task: ProjectTask) => void;
  onTaskWorkflowAction: (taskId: string, action: TaskWorkflowAction) => Promise<void>;
  onReviewTask: (taskId: string, title: string, projectName: string) => void;
  workflowActionTaskId: string | null;
  onCreateFeature: (payload: { name: string; description: string; teamId: string | null }) => Promise<void>;
  onUpdateFeature: (featureId: string, payload: { name?: string; description?: string; teamId?: string | null }) => Promise<void>;
  onDeleteFeature: (featureId: string) => Promise<void>;
  onReorderFeatures: (orderedIds: string[]) => Promise<void>;
  onAssignTaskFeature: (taskId: string, featureId: string | null) => Promise<void>;
  onAssignTaskTeam: (taskId: string, teamId: string | null) => Promise<void>;
  onCreateTeamTask: (teamId: string) => void;
  onCreateTeam: (payload: { name: string; description: string; leadUserId: string | null }) => Promise<void>;
  onUpdateTeam: (teamId: string, payload: { name?: string; description?: string; leadUserId?: string | null }) => Promise<void>;
  onDeleteTeam: (teamId: string) => Promise<void>;
  onAddTeamMember: (teamId: string, userId: string) => Promise<void>;
  onRemoveTeamMember: (teamId: string, userId: string) => Promise<void>;
}

type DetailsTab = "overview" | "progress" | "teams" | "journey" | "tasks" | "features" | "members";
type TaskStatusFilter = "ALL" | ProjectTask["status"];

export default function ProjectDetailsPage({
  project,
  tasks,
  features,
  currentUserId,
  canCreateTask,
  canManageFeatures,
  activities,
  journeyEvents,
  teams,
  teamsLoading,
  teamsError,
  canManageTeams,
  onRefreshTeams,
  unreadNotifications,
  pendingInvitations,
  onBackToProjects,
  onCreateTask,
  onOpenActivity,
  onOpenNotifications,
  onOpenInvitations,
  onInviteMember,
  onOpenTaskDiscussion,
  onTaskWorkflowAction,
  onReviewTask,
  workflowActionTaskId,
  onCreateFeature,
  onUpdateFeature,
  onDeleteFeature,
  onReorderFeatures,
  onAssignTaskFeature,
  onAssignTaskTeam,
  onCreateTeamTask,
  onCreateTeam,
  onUpdateTeam,
  onDeleteTeam,
  onAddTeamMember,
  onRemoveTeamMember,
}: ProjectDetailsPageProps) {
  const [activeTab, setActiveTab] = useState<DetailsTab>("overview");
  const [taskStatusFilter, setTaskStatusFilter] = useState<TaskStatusFilter>("ALL");
  const [taskTeamFilter, setTaskTeamFilter] = useState("ALL");
  const [showFeatureForm, setShowFeatureForm] = useState(false);
  const [editingFeature, setEditingFeature] = useState<ProjectFeature | null>(null);
  const [featureName, setFeatureName] = useState("");
  const [featureDescription, setFeatureDescription] = useState("");
  const [featureTeamId, setFeatureTeamId] = useState("");
  const [featureError, setFeatureError] = useState("");
  const [savingFeature, setSavingFeature] = useState(false);
  const [featureActionId, setFeatureActionId] = useState<string | null>(null);
  const [showTeamForm, setShowTeamForm] = useState(false);
  const [editingTeam, setEditingTeam] = useState<ProjectTeam | null>(null);
  const [teamName, setTeamName] = useState("");
  const [teamDescription, setTeamDescription] = useState("");
  const [teamLeadUserId, setTeamLeadUserId] = useState("");
  const [teamFormError, setTeamFormError] = useState("");
  const [teamError, setTeamError] = useState("");
  const [savingTeam, setSavingTeam] = useState(false);
  const [teamActionId, setTeamActionId] = useState<string | null>(null);
  const [selectedTeamMembers, setSelectedTeamMembers] = useState<Record<string, string>>({});

  const openTeamForm = (team?: ProjectTeam) => {
    setEditingTeam(team ?? null);
    setTeamName(team?.name ?? "");
    setTeamDescription(team?.description ?? "");
    setTeamLeadUserId(team?.leadUserId ?? "");
    setTeamFormError("");
    setShowTeamForm(true);
  };

  const closeTeamForm = () => {
    if (savingTeam) return;
    setShowTeamForm(false);
    setEditingTeam(null);
    setTeamFormError("");
  };

  const submitTeam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedName = teamName.trim();
    if (!normalizedName) {
      setTeamFormError("Team name is required.");
      return;
    }

    setSavingTeam(true);
    setTeamFormError("");
    try {
      const payload = {
        name: normalizedName,
        description: teamDescription.trim(),
        leadUserId: teamLeadUserId || null,
      };
      if (editingTeam) {
        await onUpdateTeam(editingTeam.id, payload);
      } else {
        await onCreateTeam(payload);
      }
      setShowTeamForm(false);
      setEditingTeam(null);
      setTeamName("");
      setTeamDescription("");
      setTeamLeadUserId("");
    } catch (error) {
      setTeamFormError(error instanceof Error ? error.message : "Could not save team.");
    } finally {
      setSavingTeam(false);
    }
  };

  const deleteTeam = async (team: ProjectTeam) => {
    if (!window.confirm(`Delete the ${team.name} team? Team membership records will be removed, but project members and their tasks will remain.`)) return;
    setTeamActionId(team.id);
    setTeamError("");
    try {
      await onDeleteTeam(team.id);
    } catch (error) {
      setTeamError(error instanceof Error ? error.message : "Could not delete team.");
    } finally {
      setTeamActionId(null);
    }
  };

  const assignTeamLead = async (team: ProjectTeam, leadUserId: string) => {
    setTeamActionId(team.id);
    setTeamError("");
    try {
      await onUpdateTeam(team.id, { leadUserId: leadUserId || null });
    } catch (error) {
      setTeamError(error instanceof Error ? error.message : "Could not update team lead.");
    } finally {
      setTeamActionId(null);
    }
  };

  const addTeamMember = async (team: ProjectTeam) => {
    const memberUserId = selectedTeamMembers[team.id];
    if (!memberUserId) return;
    setTeamActionId(team.id);
    setTeamError("");
    try {
      await onAddTeamMember(team.id, memberUserId);
      setSelectedTeamMembers((current) => ({ ...current, [team.id]: "" }));
    } catch (error) {
      setTeamError(error instanceof Error ? error.message : "Could not add team member.");
    } finally {
      setTeamActionId(null);
    }
  };

  const removeTeamMember = async (team: ProjectTeam, memberUserId: string) => {
    setTeamActionId(team.id);
    setTeamError("");
    try {
      await onRemoveTeamMember(team.id, memberUserId);
    } catch (error) {
      setTeamError(error instanceof Error ? error.message : "Could not remove team member.");
    } finally {
      setTeamActionId(null);
    }
  };

  const openFeatureForm = (feature?: ProjectFeature) => {
    setEditingFeature(feature ?? null);
    setFeatureName(feature?.name ?? "");
    setFeatureDescription(feature?.description ?? "");
    setFeatureTeamId(feature?.teamId ?? (canManageFeatures ? "" : memberTeams[0]?.id ?? ""));
    setFeatureError("");
    setShowFeatureForm(true);
  };

  const closeFeatureForm = () => {
    if (savingFeature) return;
    setShowFeatureForm(false);
    setEditingFeature(null);
    setFeatureError("");
  };

  const submitFeature = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedName = featureName.trim();
    if (!normalizedName) {
      setFeatureError("Feature name is required.");
      return;
    }
    setSavingFeature(true);
    setFeatureError("");
    try {
      const payload = { name: normalizedName, description: featureDescription.trim() };
      if (editingFeature) {
        await onUpdateFeature(editingFeature.id, {
          ...payload,
          ...(canManageFeatures ? { teamId: featureTeamId || null } : {}),
        });
      } else {
        await onCreateFeature({ ...payload, teamId: featureTeamId || null });
      }
      setShowFeatureForm(false);
      setEditingFeature(null);
      setFeatureName("");
      setFeatureDescription("");
      setFeatureTeamId("");
    } catch (error) {
      setFeatureError(error instanceof Error ? error.message : "Could not save feature.");
    } finally {
      setSavingFeature(false);
    }
  };

  const deleteFeature = async (feature: ProjectFeature) => {
    if (!window.confirm(`Delete "${feature.name}"? Its tasks will remain in the project without a feature.`)) return;
    setFeatureActionId(feature.id);
    try {
      await onDeleteFeature(feature.id);
    } catch (error) {
      setFeatureError(error instanceof Error ? error.message : "Could not delete feature.");
    } finally {
      setFeatureActionId(null);
    }
  };

  const moveFeature = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= features.length) return;
    const next = [...features];
    const currentFeature = next[index];
    const targetFeature = next[targetIndex];
    if (!currentFeature || !targetFeature) return;
    next[index] = targetFeature;
    next[targetIndex] = currentFeature;
    setFeatureActionId(currentFeature.id);
    try {
      await onReorderFeatures(next.map((feature) => feature.id));
    } catch (error) {
      setFeatureError(error instanceof Error ? error.message : "Could not reorder features.");
    } finally {
      setFeatureActionId(null);
    }
  };

  const completed = tasks.filter((task) => task.status === "COMPLETED").length;
  const toDo = tasks.filter((task) => task.status === "TODO").length;
  const inProgress = tasks.filter((task) => task.status === "IN_PROGRESS").length;
  const inReview = tasks.filter((task) => task.status === "IN_REVIEW").length;
  const progress = tasks.length ? Math.round((completed / tasks.length) * 100) : 0;
  const membership = project.members.find((member) => member.user.id === currentUserId);
  const tasksByTeam = useMemo(() => {
    const grouped = new Map<string, ProjectTask[]>();
    tasks.forEach((task) => {
      if (!task.teamId) return;
      const current = grouped.get(task.teamId) ?? [];
      current.push(task);
      grouped.set(task.teamId, current);
    });
    return grouped;
  }, [tasks]);
  const visibleTasks = useMemo(() => tasks.filter((task) =>
    (taskStatusFilter === "ALL" || task.status === taskStatusFilter) &&
    (taskTeamFilter === "ALL" || task.teamId === taskTeamFilter),
  ), [tasks, taskStatusFilter, taskTeamFilter]);
  const projectAdmins = project.members.filter((member) => member.role === "ADMIN");
  const memberTeams = teams.filter((team) =>
    team.members.some((member) => member.userId === currentUserId),
  );
  const canCreateFeature = canManageFeatures || memberTeams.length > 0;
  const canEditFeature = (feature: ProjectFeature) =>
    canManageFeatures ||
    feature.createdBy.id === currentUserId ||
    memberTeams.some((team) => team.id === feature.teamId);
  const canManageTeamRoster = (team: ProjectTeam) =>
    membership?.role === "OWNER" ||
    membership?.role === "ADMIN" ||
    team.leadUserId === currentUserId;
  const journeyCanvasWidth = Math.max(720, journeyEvents.length * 220 + 40);
  const journeyPoints = journeyEvents.map((event, index) => ({
    event,
    x: 110 + index * 220,
    y: index % 2 === 0 ? 195 : 95,
    cardTop: index % 2 === 0 ? 82 : 125,
  }));
  const journeyPath = journeyPoints.length === 0
    ? ""
    : journeyPoints.reduce((path, point, index) => {
      if (index === 0) return `M 18 ${point.y} L ${point.x} ${point.y}`;
      const previous = journeyPoints[index - 1];
      if (!previous) return path;
      const middleX = (previous.x + point.x) / 2;
      return `${path} C ${middleX} ${previous.y}, ${middleX} ${point.y}, ${point.x} ${point.y}`;
    }, "") + ` L ${journeyCanvasWidth - 18} ${journeyPoints[journeyPoints.length - 1]?.y ?? 150}`;

  const renderTaskRows = (items: ProjectTask[]) => items.length === 0 ? (
    <div className="tf-project-empty">
      <ListTodo size={18} />
      <strong>No tasks in this view</strong>
      <span>Tasks added to this project will appear here.</span>
    </div>
  ) : (
    <div className="tf-project-work-task-list">
      {items.map((task) => (
        <article className="tf-project-work-task-row" key={task.id}>
          <span className={`tf-priority-dot ${task.priority.toLowerCase()}`} />
          <div className="tf-project-work-task-copy">
            <strong>{task.title}</strong>
            <small>
              {task.assignedTo ? `Assigned to ${task.assignedTo.name}` : "Unassigned"}
              {task.createdBy?.name ? ` · Created by ${task.createdBy.name}` : ""}
              {task.updatedAt ? ` · Updated ${formatDate(task.updatedAt)}` : ""}
            </small>
            {task.description?.trim() && (
              <p className="tf-project-work-task-description">{task.description}</p>
            )}
            {task.feature && !canManageFeatures && (
              <span className="tf-project-task-feature-label"><Flag size={11} /> {task.feature.name}</span>
            )}
            {canManageFeatures && (
              <select
                className="tf-task-feature-select"
                aria-label={`Feature for ${task.title}`}
                value={task.featureId ?? ""}
                onChange={(event) => void onAssignTaskFeature(task.id, event.target.value || null)}
              >
                <option value="">No feature</option>
                {features.map((feature) => (
                  <option key={feature.id} value={feature.id}>{feature.name}</option>
                ))}
              </select>
            )}
            {!canManageFeatures && task.team && (
              <span className="tf-project-task-team-label"><Users size={11} /> {task.team.name}</span>
            )}
            {canManageFeatures && (
              <select
                className="tf-task-team-select"
                aria-label={`Team for ${task.title}`}
                value={task.teamId ?? ""}
                onChange={(event) => void onAssignTaskTeam(task.id, event.target.value || null)}
              >
                <option value="">Project-level task</option>
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>{team.name}</option>
                ))}
              </select>
            )}
          </div>
          <span className={`tf-status-pill task-${task.status.toLowerCase()}`}>{statusLabel(task.status)}</span>
          <span className={`tf-project-work-priority ${task.priority.toLowerCase()}`}>{task.priority}</span>
          <small className="tf-project-work-due">{task.dueDate ? formatDate(task.dueDate) : "No due date"}</small>
          <button className="tf-task-discuss-button" type="button" onClick={() => onOpenTaskDiscussion(task)} aria-label={`Open discussion for ${task.title}`}>
            <MessageSquare size={13} /> Discuss
          </button>
          <TaskWorkflowActions taskId={task.id} task={task} busy={workflowActionTaskId === task.id} onAction={onTaskWorkflowAction} onReview={onReviewTask} />
        </article>
      ))}
    </div>
  );

  return (
    <div className="tf-project-workspace">
      <div className="tf-project-workspace-toolbar">
        <button className="tf-project-back-button" type="button" onClick={onBackToProjects}>
          <ArrowLeft size={14} /> All projects
        </button>
        <div className="tf-project-workspace-identity">
          <span className={`tf-status-pill ${project.status.toLowerCase()}`}>{statusLabel(project.status)}</span>
          {membership && (
            <span className="tf-project-role-pill">
              <ShieldCheck size={12} /> Your role: {membership.role.toLowerCase()}
            </span>
          )}
          <span className="tf-project-role-pill">Updated {formatDate(project.updatedAt)}</span>
          {(membership?.role === "OWNER" || membership?.role === "ADMIN") && project.status === "ACTIVE" && (
            <button className="tf-secondary-button tf-small-button" type="button" onClick={onInviteMember}>
              <UserPlus size={14} /> Invite member
            </button>
          )}
          {canCreateTask && project.status === "ACTIVE" && (
            <button className="tf-primary-button tf-small-button" type="button" onClick={onCreateTask}>
              <Plus size={14} /> New task
            </button>
          )}
        </div>
      </div>

      <div className="tf-project-workspace-tabs" role="tablist" aria-label="Project sections">
        <button type="button" role="tab" aria-selected={activeTab === "overview"} className={activeTab === "overview" ? "active" : ""} onClick={() => setActiveTab("overview")}>
          Overview
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "progress"} className={activeTab === "progress" ? "active" : ""} onClick={() => setActiveTab("progress")}>
          Progress
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "teams"} className={activeTab === "teams" ? "active" : ""} onClick={() => setActiveTab("teams")}>
          Teams <span>{teams.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "journey"} className={activeTab === "journey" ? "active" : ""} onClick={() => setActiveTab("journey")}>
          Journey <span>{journeyEvents.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "tasks"} className={activeTab === "tasks" ? "active" : ""} onClick={() => setActiveTab("tasks")}>
          Tasks <span>{tasks.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "features"} className={activeTab === "features" ? "active" : ""} onClick={() => setActiveTab("features")}>
          Features <span>{features.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "members"} className={activeTab === "members" ? "active" : ""} onClick={() => setActiveTab("members")}>
          Members <span>{project.members.length}</span>
        </button>
      </div>

      {activeTab === "overview" && (
        <>
          <div className="tf-project-work-metrics">
            <article className="tf-project-work-metric"><span><ListTodo size={16} /></span><small>Total tasks</small><strong>{tasks.length}</strong></article>
            <article className="tf-project-work-metric"><span><Clock3 size={16} /></span><small>To do</small><strong>{toDo}</strong></article>
            <article className="tf-project-work-metric"><span><Users size={16} /></span><small>In progress</small><strong>{inProgress}</strong></article>
            <article className="tf-project-work-metric"><span><CheckCircle2 size={16} /></span><small>Completed</small><strong>{completed}</strong></article>
          </div>

          <div className="tf-project-work-grid">
            <section className="tf-panel tf-project-progress-panel">
              <div className="tf-panel-heading">
                <div><h2>Project progress</h2><p>Completion across this project’s tasks</p></div>
                <strong className="tf-project-progress-value">{progress}%</strong>
              </div>
              <div className="tf-project-progress-track"><span style={{ width: `${progress}%` }} /></div>
              <div className="tf-project-progress-legend"><span>{completed} completed</span><span>{tasks.length - completed} remaining</span></div>
              <div className="tf-project-description">
                <small>ABOUT THIS PROJECT</small>
                <p>{project.description?.trim() || "No project description has been added yet."}</p>
              </div>
            </section>

            <section className="tf-panel tf-project-summary-panel">
              <div className="tf-panel-heading"><div><h2>Task status</h2><p>Current workload</p></div></div>
              <div className="tf-project-status-line"><span><i className="todo" /> To do</span><strong>{toDo}</strong></div>
              <div className="tf-project-status-line"><span><i className="progress" /> In progress</span><strong>{inProgress}</strong></div>
              <div className="tf-project-status-line"><span><i className="review" /> In review</span><strong>{inReview}</strong></div>
              <div className="tf-project-status-line"><span><i className="completed" /> Completed</span><strong>{completed}</strong></div>
            </section>
          </div>

          <section className="tf-panel tf-project-work-tasks-panel">
            <div className="tf-panel-heading">
              <div><h2>Project tasks</h2><p>Latest work in {project.name}</p></div>
              <button className="tf-panel-link tf-project-view-all" type="button" onClick={() => setActiveTab("tasks")}>
                View all <ArrowRight size={14} />
              </button>
            </div>
            {renderTaskRows(tasks.slice(0, 6))}
          </section>

          <div className="tf-project-global-panels">
            <section className="tf-panel tf-project-global-activity">
              <div className="tf-panel-heading">
                <div><h2>Workspace activity</h2><p>Latest updates across all your projects</p></div>
                <button className="tf-panel-icon-button" type="button" onClick={onOpenActivity} aria-label="Open all workspace activity">
                  <ArrowRight size={15} />
                </button>
              </div>
              {activities.length === 0 ? (
                <div className="tf-project-global-empty">No recent workspace activity yet.</div>
              ) : (
                <div className="tf-project-global-activity-list">
                  {activities.slice(0, 4).map((activity) => (
                    <article className="tf-project-global-activity-row" key={activity.id}>
                      <span className="tf-project-global-activity-dot" />
                      <div>
                        <strong>{activity.actor?.name || "A teammate"} {activity.action.toLowerCase().replaceAll("_", " ")}</strong>
                        <small>{activity.project.name} · {formatDate(activity.createdAt)}</small>
                      </div>
                    </article>
                  ))}
                </div>
              )}
              <button className="tf-panel-link" type="button" onClick={onOpenActivity}>
                View all workspace activity <ArrowRight size={14} />
              </button>
            </section>

            <section className="tf-panel tf-project-global-inbox">
              <div className="tf-panel-heading"><div><h2>Workspace inbox</h2><p>Updates from every project you belong to</p></div></div>
              <button className="tf-project-global-inbox-row" type="button" onClick={onOpenNotifications}>
                <span className="tf-project-global-inbox-icon"><Bell size={15} /></span>
                <span><strong>Notifications</strong><small>Unread workspace updates</small></span>
                <b>{unreadNotifications}</b>
                <ArrowRight size={14} />
              </button>
              <button className="tf-project-global-inbox-row" type="button" onClick={onOpenInvitations}>
                <span className="tf-project-global-inbox-icon"><Mail size={15} /></span>
                <span><strong>Project invitations</strong><small>Invitations across your workspace</small></span>
                <b>{pendingInvitations}</b>
                <ArrowRight size={14} />
              </button>
              <p className="tf-project-global-inbox-note">These are workspace-wide, not limited to {project.name}.</p>
            </section>
          </div>
        </>
      )}

      {activeTab === "progress" && (
        <TeamProgressPanel
          teams={teams}
          features={features}
          tasks={tasks}
          teamsLoading={teamsLoading}
          teamsError={teamsError}
          onRefreshTeams={onRefreshTeams}
          onViewTeamTasks={(teamId) => {
            setTaskTeamFilter(teamId);
            setTaskStatusFilter("ALL");
            setActiveTab("tasks");
          }}
          onViewProjectTasks={() => {
            setTaskTeamFilter("ALL");
            setTaskStatusFilter("ALL");
            setActiveTab("tasks");
          }}
        />
      )}

      {activeTab === "teams" && (
        <section className="tf-panel tf-project-teams-panel">
          <div className="tf-panel-heading">
            <div>
              <h2>Project teams</h2>
              <p>Organize project members into groups with a clear team lead and shared responsibility.</p>
            </div>
            {canManageTeams && project.status === "ACTIVE" && (
              <button className="tf-primary-button tf-small-button" type="button" onClick={() => openTeamForm()}>
                <Plus size={14} /> Create team
              </button>
            )}
          </div>
          <p className="tf-project-teams-access-note">
            Every project member can view all teams. People can belong to more than one team.
          </p>

          {teamError && <p className="tf-form-error">{teamError}</p>}

          {showTeamForm && canManageTeams && (
            <form className="tf-feature-form tf-team-form" onSubmit={submitTeam}>
              <div className="tf-feature-form-heading">
                <strong>{editingTeam ? "Edit team" : "Create a project team"}</strong>
                <button type="button" className="tf-modal-close" aria-label="Close team form" onClick={closeTeamForm} disabled={savingTeam}>
                  <X size={15} />
                </button>
              </div>
              <label htmlFor="tf-team-name">Team name</label>
              <input id="tf-team-name" value={teamName} onChange={(event) => setTeamName(event.target.value)} maxLength={100} placeholder="e.g. Authentication team" required />
              <label htmlFor="tf-team-description">What is this team responsible for? <span>Optional</span></label>
              <textarea id="tf-team-description" value={teamDescription} onChange={(event) => setTeamDescription(event.target.value)} maxLength={2000} rows={2} placeholder="Describe the team's area of responsibility." />
              <label htmlFor="tf-team-lead">Team lead <span>Project Admin only</span></label>
              <select id="tf-team-lead" value={teamLeadUserId} onChange={(event) => setTeamLeadUserId(event.target.value)}>
                <option value="">Assign later</option>
                {projectAdmins.map((admin) => (
                  <option key={admin.user.id} value={admin.user.id}>{admin.user.name} · Admin</option>
                ))}
              </select>
              {projectAdmins.length === 0 && (
                <small className="tf-team-form-hint">There are no project Admins available yet. Invite or promote an Admin before assigning a team lead.</small>
              )}
              {teamFormError && <p className="tf-form-error">{teamFormError}</p>}
              <div className="tf-modal-actions">
                <button type="button" className="tf-secondary-button" onClick={closeTeamForm} disabled={savingTeam}>Cancel</button>
                <button type="submit" className="tf-primary-button" disabled={savingTeam}>{savingTeam ? "Saving…" : editingTeam ? "Save team" : "Create team"}</button>
              </div>
            </form>
          )}

          {teamsLoading ? (
            <div className="tf-project-empty tf-project-teams-empty">
              <Users size={22} />
              <strong>Loading project teams…</strong>
              <span>Fetching the teams and their current membership.</span>
            </div>
          ) : teamsError ? (
            <div className="tf-project-empty tf-project-teams-empty">
              <Users size={22} />
              <strong>Could not load project teams</strong>
              <span>{teamsError}</span>
              <button type="button" className="tf-secondary-button tf-small-button" onClick={() => void onRefreshTeams()}>Try again</button>
            </div>
          ) : teams.length === 0 ? (
            <div className="tf-project-empty tf-project-teams-empty">
              <Users size={22} />
              <strong>No teams created yet</strong>
              <span>{canManageTeams ? "Create your first team, then assign a project Admin as its lead and add project members." : "Teams created by the project owner will appear here."}</span>
            </div>
          ) : (
            <div className="tf-project-team-list">
              {teams.map((team) => {
                const teamTasks = tasksByTeam.get(team.id) ?? [];
                const completedTeamTasks = teamTasks.filter((task) => task.status === "COMPLETED").length;
                const teamFeatures = features.filter((feature) =>
                  feature.teamId === team.id ||
                  teamTasks.some((task) => task.featureId === feature.id),
                );
                const canCreateForTeam = canCreateTask && (
                  canManageFeatures || team.members.some((member) => member.userId === currentUserId)
                );
                const canManageRoster = canManageTeamRoster(team) && project.status === "ACTIVE";
                const availableMembers = project.members.filter(
                  (member) => !team.members.some((teamMember) => teamMember.userId === member.user.id),
                );
                return (
                  <article className="tf-project-team-card" key={team.id}>
                    <div className="tf-project-team-card-header">
                      <div className="tf-project-team-card-title">
                        <span className="tf-project-team-icon"><Users size={17} /></span>
                        <div>
                          <h3>{team.name}</h3>
                          <small>{team.members.length} {team.members.length === 1 ? "member" : "members"}</small>
                        </div>
                      </div>
                      {canManageTeams && project.status === "ACTIVE" && (
                        <div className="tf-project-team-actions">
                          <button type="button" title="Edit team" aria-label={`Edit ${team.name}`} onClick={() => openTeamForm(team)}><Pencil size={14} /></button>
                          <button type="button" title="Delete team" aria-label={`Delete ${team.name}`} className="danger" disabled={teamActionId === team.id} onClick={() => void deleteTeam(team)}><Trash2 size={14} /></button>
                        </div>
                      )}
                    </div>
                    {team.description && <p className="tf-project-team-description">{team.description}</p>}

                    <div className="tf-project-team-lead">
                      <div>
                        <small>TEAM LEAD</small>
                        {team.lead ? (
                          <div className="tf-project-team-lead-person">
                            <Avatar user={team.lead} size="sm" />
                            <strong>{team.lead.name}</strong>
                            <span>Project Admin</span>
                          </div>
                        ) : (
                          <span className="tf-project-team-unassigned">No team lead assigned</span>
                        )}
                      </div>
                      {canManageTeams && project.status === "ACTIVE" && (
                        <select
                          aria-label={`Team lead for ${team.name}`}
                          value={team.leadUserId ?? ""}
                          disabled={teamActionId === team.id}
                          onChange={(event) => void assignTeamLead(team, event.target.value)}
                        >
                          <option value="">Unassigned</option>
                          {projectAdmins.map((admin) => (
                            <option key={admin.user.id} value={admin.user.id}>{admin.user.name}</option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div className="tf-project-team-members-heading">
                      <strong>Team members</strong>
                      {canManageRoster && <span>Managed by owner, admins or team lead</span>}
                    </div>
                    {team.members.length === 0 ? (
                      <div className="tf-project-team-no-members">No members have been added to this team yet.</div>
                    ) : (
                      <div className="tf-project-team-member-list">
                        {team.members.map((member) => (
                          <div className="tf-project-team-member" key={member.userId}>
                            <Avatar user={member.user} size="sm" />
                            <div className="tf-project-team-member-copy">
                              <strong>{member.user.name}{member.userId === currentUserId ? " (you)" : ""}</strong>
                              <small>{member.projectRole.toLowerCase()}</small>
                            </div>
                            {team.leadUserId === member.userId && <span className="tf-project-team-lead-badge"><ShieldCheck size={11} /> Lead</span>}
                            {canManageRoster && team.leadUserId !== member.userId && (
                              <button
                                type="button"
                                className="tf-project-team-remove"
                                title={`Remove ${member.user.name} from ${team.name}`}
                                aria-label={`Remove ${member.user.name} from ${team.name}`}
                                disabled={teamActionId === team.id}
                                onClick={() => void removeTeamMember(team, member.userId)}
                              >
                                <X size={13} />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="tf-project-team-work">
                      <div className="tf-project-team-work-heading">
                        <div>
                          <strong>Team workspace</strong>
                          <small>{completedTeamTasks} of {teamTasks.length} tasks completed</small>
                        </div>
                        <div className="tf-project-team-work-actions">
                          {teamTasks.length > 0 && <button type="button" className="tf-panel-link tf-project-team-view-tasks" onClick={() => { setTaskTeamFilter(team.id); setTaskStatusFilter("ALL"); setActiveTab("tasks"); }}>View team tasks <ArrowRight size={12} /></button>}
                          {canCreateForTeam && project.status === "ACTIVE" && <button type="button" className="tf-secondary-button tf-small-button" onClick={() => onCreateTeamTask(team.id)}><Plus size={12} /> Add task</button>}
                        </div>
                      </div>
                      <div className="tf-project-progress-track">
                        <span style={{ width: teamTasks.length ? ((completedTeamTasks / teamTasks.length) * 100) + "%" : "0%" }} />
                      </div>
                      {teamFeatures.length > 0 && (
                        <div className="tf-project-team-feature-chips">
                          {teamFeatures.map((feature) => (
                            <span key={feature.id}>{feature.name}</span>
                          ))}
                        </div>
                      )}
                      {teamTasks.length === 0 ? (
                        <small className="tf-project-team-empty-work">No tasks assigned to this team yet.</small>
                      ) : (
                        <div className="tf-project-team-task-list">
                          {teamTasks.slice(0, 4).map((task) => (
                            <div key={task.id}>
                              <span>{task.title}</span>
                              <small>{statusLabel(task.status)}</small>
                            </div>
                          ))}
                          {teamTasks.length > 4 && <small>and {teamTasks.length - 4} more tasks</small>}
                        </div>
                      )}
                    </div>

                    {canManageRoster && (
                      <div className="tf-project-team-add-member">
                        <select
                          aria-label={`Add member to ${team.name}`}
                          value={selectedTeamMembers[team.id] ?? ""}
                          disabled={availableMembers.length === 0 || teamActionId === team.id}
                          onChange={(event) => setSelectedTeamMembers((current) => ({ ...current, [team.id]: event.target.value }))}
                        >
                          <option value="">{availableMembers.length === 0 ? "All project members are in this team" : "Choose a project member"}</option>
                          {availableMembers.map((member) => (
                            <option key={member.user.id} value={member.user.id}>{member.user.name} · {member.role.toLowerCase()}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="tf-secondary-button tf-small-button"
                          disabled={!selectedTeamMembers[team.id] || teamActionId === team.id}
                          onClick={() => void addTeamMember(team)}
                        >
                          <Plus size={13} /> Add member
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === "journey" && (
        <section className="tf-panel tf-project-journey-panel">
          <div className="tf-panel-heading">
            <div>
              <h2>Team journey</h2>
              <p>Recent task completions, arranged in chronological order</p>
            </div>
            <span className="tf-project-journey-count">{journeyEvents.length} completed</span>
          </div>
          {journeyEvents.length === 0 ? (
            <div className="tf-project-empty tf-project-journey-empty">
              <CheckCircle2 size={20} />
              <strong>No completion events recorded yet</strong>
              <span>When a teammate completes a task, their name and completed work will appear on this journey. Tasks completed before completion tracking was added may not have historical events.</span>
            </div>
          ) : (
            <>
              <div className="tf-project-journey-scroll" aria-label="Project task completion timeline">
                <div className="tf-project-journey-canvas" style={{ width: journeyCanvasWidth }}>
                  <svg className="tf-project-journey-svg" width={journeyCanvasWidth} height="300" viewBox={`0 0 ${journeyCanvasWidth} 300`} role="img" aria-label="Curved timeline connecting completed project tasks">
                    <path d={journeyPath} pathLength={1} className="tf-project-journey-path" />
                    {journeyPoints.map((point, index) => (
                      <g
                        key={point.event.id}
                        className="tf-project-journey-node"
                        style={{ animationDelay: `${Math.min(index * 115, 1265)}ms` }}
                      >
                        <circle cx={point.x} cy={point.y} r="17" className="tf-project-journey-node-ring" />
                        <circle cx={point.x} cy={point.y} r="5" className="tf-project-journey-node-core" />
                      </g>
                    ))}
                  </svg>
                  {journeyPoints.map((point, index) => {
                    const actorName = point.event.actor?.name || "A teammate";
                    const taskTitle = point.event.metadata?.taskTitle?.trim() || "Completed a task";
                    const featureName = point.event.metadata?.featureName?.trim() || point.event.metadata?.milestoneName?.trim();
                    return (
                      <article
                        className="tf-project-journey-card"
                        key={point.event.id}
                        style={{
                          left: point.x,
                          top: point.cardTop,
                          animationDelay: `${Math.min(index * 115 + 180, 1445)}ms`,
                        }}
                      >
                        <div className="tf-project-journey-card-person">
                          <span className="tf-project-journey-avatar" aria-hidden="true">{actorName.charAt(0).toUpperCase()}</span>
                          <strong>{actorName}</strong>
                          <time dateTime={point.event.createdAt}>{formatDate(point.event.createdAt)}</time>
                        </div>
                        <p>completed <strong>{taskTitle}</strong></p>
                        {featureName && <small>{featureName}</small>}
                      </article>
                    );
                  })}
                </div>
              </div>
              <p className="tf-project-journey-footnote">New completion points are added automatically when a project task is marked complete. Scroll horizontally to explore the recorded completion history.</p>
            </>
          )}
        </section>
      )}

      {activeTab === "tasks" && (
        <section className="tf-panel tf-project-work-tasks-panel">
          <div className="tf-panel-heading">
            <div><h2>Project tasks</h2><p>Every task shared with members of {project.name}</p></div>
          </div>
          <div className="tf-project-task-filters">
            <label className="tf-project-task-filter"><span>Team</span>
              <select value={taskTeamFilter} onChange={(event) => setTaskTeamFilter(event.target.value)}>
                <option value="ALL">All teams</option>
                {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
              </select>
            </label>
            {(["ALL", "TODO", "IN_PROGRESS", "IN_REVIEW", "COMPLETED"] as const).map((status) => (
              <button key={status} type="button" className={taskStatusFilter === status ? "active" : ""} onClick={() => setTaskStatusFilter(status)}>
                {status === "ALL" ? "All" : statusLabel(status)}
              </button>
            ))}
          </div>
          {renderTaskRows(visibleTasks)}
        </section>
      )}

      {activeTab === "features" && (
        <section className="tf-panel tf-project-features-panel">
          <div className="tf-panel-heading">
            <div>
              <h2>Project features</h2>
              <p>Define meaningful project deliverables, assign an owning team, and track completion through their tasks.</p>
            </div>
            {canCreateFeature && project.status === "ACTIVE" && (
              <button className="tf-primary-button tf-small-button" type="button" onClick={() => openFeatureForm()}>
                <Plus size={14} /> Add feature
              </button>
            )}
          </div>

          {showFeatureForm && (canCreateFeature || Boolean(editingFeature && canEditFeature(editingFeature))) && (
            <form className="tf-feature-form" onSubmit={submitFeature}>
              <div className="tf-feature-form-heading">
                <strong>{editingFeature ? "Edit feature" : "New feature"}</strong>
                <button type="button" className="tf-modal-close" aria-label="Close feature form" onClick={closeFeatureForm} disabled={savingFeature}>
                  <X size={15} />
                </button>
              </div>
              <label htmlFor="tf-feature-name">Name</label>
              <input id="tf-feature-name" value={featureName} onChange={(event) => setFeatureName(event.target.value)} maxLength={100} placeholder="e.g. User authentication" required />
              <label htmlFor="tf-feature-description">Description <span>Optional</span></label>
              <textarea id="tf-feature-description" value={featureDescription} onChange={(event) => setFeatureDescription(event.target.value)} maxLength={2000} rows={2} placeholder="Describe the outcome this feature should deliver." />
              <label htmlFor="tf-feature-team">Owning team <span>{canManageFeatures ? "Optional" : "Required"}</span></label>
              <select
                id="tf-feature-team"
                value={featureTeamId}
                onChange={(event) => setFeatureTeamId(event.target.value)}
                disabled={Boolean(editingFeature && !canManageFeatures)}
              >
                {canManageFeatures && <option value="">Project-wide feature</option>}
                {(canManageFeatures ? teams : memberTeams).map((team) => (
                  <option key={team.id} value={team.id}>{team.name}</option>
                ))}
              </select>
              {featureError && <p className="tf-form-error">{featureError}</p>}
              <div className="tf-modal-actions">
                <button type="button" className="tf-secondary-button" onClick={closeFeatureForm} disabled={savingFeature}>Cancel</button>
                <button type="submit" className="tf-primary-button" disabled={savingFeature}>{savingFeature ? "Saving…" : editingFeature ? "Save changes" : "Create feature"}</button>
              </div>
            </form>
          )}

          {!showFeatureForm && featureError && <p className="tf-form-error">{featureError}</p>}

          {features.length === 0 ? (
            <div className="tf-project-empty">
              <Flag size={20} />
              <strong>No features yet</strong>
              <span>{canCreateFeature ? "Create a meaningful deliverable, assign its owning team, then break it into tasks." : "Features created by project managers and team members will appear here."}</span>
            </div>
          ) : (
            <div className="tf-project-feature-list">
              {features.map((feature, index) => (
                <article className="tf-project-feature-row" key={feature.id}>
                  <span className="tf-project-feature-number">{String(index + 1).padStart(2, "0")}</span>
                  <div className="tf-project-feature-main">
                    <div className="tf-project-feature-title">
                      <strong>{feature.name}</strong>
                      <span>{feature.progress}%</span>
                    </div>
                    {feature.description && <p>{feature.description}</p>}
                    <div className="tf-project-progress-track"><span style={{ width: `${feature.progress}%` }} /></div>
                    <small>
                      {feature.completedTaskCount} of {feature.taskCount} tasks completed · Created by {feature.createdBy.name}
                      {feature.team?.name ? ` · Owned by ${feature.team.name}` : " · Project-wide"}
                    </small>
                  </div>
                  {canEditFeature(feature) && (
                    <div className="tf-project-feature-actions">
                      {canManageFeatures && (
                        <>
                          <button type="button" aria-label={`Move ${feature.name} up`} title="Move up" disabled={index === 0 || featureActionId === feature.id} onClick={() => void moveFeature(index, -1)}><ChevronUp size={14} /></button>
                          <button type="button" aria-label={`Move ${feature.name} down`} title="Move down" disabled={index === features.length - 1 || featureActionId === feature.id} onClick={() => void moveFeature(index, 1)}><ChevronDown size={14} /></button>
                        </>
                      )}
                      <button type="button" aria-label={`Edit ${feature.name}`} title="Edit" onClick={() => openFeatureForm(feature)}><Pencil size={14} /></button>
                      <button type="button" aria-label={`Delete ${feature.name}`} title="Delete" className="danger" disabled={featureActionId === feature.id} onClick={() => void deleteFeature(feature)}><Trash2 size={14} /></button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === "members" && (
        <section className="tf-panel tf-project-members-panel">
          <div className="tf-panel-heading">
            <div><h2>Project members</h2><p>People collaborating in this project</p></div>
            <div className="tf-project-member-heading-actions">
              <span className="tf-count-pill">{project.members.length} members</span>
              {(membership?.role === "OWNER" || membership?.role === "ADMIN") && project.status === "ACTIVE" && (
                <button className="tf-secondary-button tf-small-button" type="button" onClick={onInviteMember}>
                  <UserPlus size={14} /> Invite
                </button>
              )}
            </div>
          </div>
          {project.members.length === 0 ? (
            <div className="tf-project-empty"><Users size={18} /><strong>No members yet</strong><span>Members added to this project will appear here.</span></div>
          ) : (
            <div className="tf-project-member-list">
              {project.members.map((member) => (
                <article className="tf-project-member-row" key={member.user.id}>
                  <Avatar user={member.user} size="md" />
                  <div>
                    <strong>{member.user.name}{member.user.id === currentUserId ? " (you)" : ""}</strong>
                    <small>{member.user.email}</small>
                  </div>
                  <span>{member.role.toLowerCase()}</span>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
