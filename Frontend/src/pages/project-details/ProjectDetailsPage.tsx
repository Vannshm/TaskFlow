import { useState } from "react";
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
  type ProjectMilestone,
  type ProjectTeam,
  type ProjectTask,
} from "../projects/Projects";
import { formatDate, statusLabel } from "../projects/projectUtils";
import "../projects/Projects.css";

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
    milestoneName?: string | null;
  } | null;
}

interface ProjectDetailsPageProps {
  project: Project;
  tasks: ProjectTask[];
  milestones: ProjectMilestone[];
  currentUserId: string;
  canCreateTask: boolean;
  canManageMilestones: boolean;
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
  onCreateMilestone: (payload: { name: string; description: string }) => Promise<void>;
  onUpdateMilestone: (milestoneId: string, payload: { name: string; description: string }) => Promise<void>;
  onDeleteMilestone: (milestoneId: string) => Promise<void>;
  onReorderMilestones: (orderedIds: string[]) => Promise<void>;
  onAssignTaskMilestone: (taskId: string, milestoneId: string | null) => Promise<void>;
  onCreateTeam: (payload: { name: string; description: string; leadUserId: string | null }) => Promise<void>;
  onUpdateTeam: (teamId: string, payload: { name?: string; description?: string; leadUserId?: string | null }) => Promise<void>;
  onDeleteTeam: (teamId: string) => Promise<void>;
  onAddTeamMember: (teamId: string, userId: string) => Promise<void>;
  onRemoveTeamMember: (teamId: string, userId: string) => Promise<void>;
}

type DetailsTab = "overview" | "teams" | "journey" | "tasks" | "milestones" | "members";
type TaskStatusFilter = "ALL" | ProjectTask["status"];

export default function ProjectDetailsPage({
  project,
  tasks,
  milestones,
  currentUserId,
  canCreateTask,
  canManageMilestones,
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
  onCreateMilestone,
  onUpdateMilestone,
  onDeleteMilestone,
  onReorderMilestones,
  onAssignTaskMilestone,
  onCreateTeam,
  onUpdateTeam,
  onDeleteTeam,
  onAddTeamMember,
  onRemoveTeamMember,
}: ProjectDetailsPageProps) {
  const [activeTab, setActiveTab] = useState<DetailsTab>("overview");
  const [taskStatusFilter, setTaskStatusFilter] = useState<TaskStatusFilter>("ALL");
  const [showMilestoneForm, setShowMilestoneForm] = useState(false);
  const [editingMilestone, setEditingMilestone] = useState<ProjectMilestone | null>(null);
  const [milestoneName, setMilestoneName] = useState("");
  const [milestoneDescription, setMilestoneDescription] = useState("");
  const [milestoneError, setMilestoneError] = useState("");
  const [savingMilestone, setSavingMilestone] = useState(false);
  const [milestoneActionId, setMilestoneActionId] = useState<string | null>(null);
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

  const openMilestoneForm = (milestone?: ProjectMilestone) => {
    setEditingMilestone(milestone ?? null);
    setMilestoneName(milestone?.name ?? "");
    setMilestoneDescription(milestone?.description ?? "");
    setMilestoneError("");
    setShowMilestoneForm(true);
  };

  const closeMilestoneForm = () => {
    if (savingMilestone) return;
    setShowMilestoneForm(false);
    setEditingMilestone(null);
    setMilestoneError("");
  };

  const submitMilestone = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedName = milestoneName.trim();
    if (!normalizedName) {
      setMilestoneError("Milestone name is required.");
      return;
    }
    setSavingMilestone(true);
    setMilestoneError("");
    try {
      const payload = { name: normalizedName, description: milestoneDescription.trim() };
      if (editingMilestone) {
        await onUpdateMilestone(editingMilestone.id, payload);
      } else {
        await onCreateMilestone(payload);
      }
      setShowMilestoneForm(false);
      setEditingMilestone(null);
      setMilestoneName("");
      setMilestoneDescription("");
    } catch (error) {
      setMilestoneError(error instanceof Error ? error.message : "Could not save milestone.");
    } finally {
      setSavingMilestone(false);
    }
  };

  const deleteMilestone = async (milestone: ProjectMilestone) => {
    if (!window.confirm(`Delete "${milestone.name}"? Its tasks will remain in the project without a milestone.`)) return;
    setMilestoneActionId(milestone.id);
    try {
      await onDeleteMilestone(milestone.id);
    } catch (error) {
      setMilestoneError(error instanceof Error ? error.message : "Could not delete milestone.");
    } finally {
      setMilestoneActionId(null);
    }
  };

  const moveMilestone = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= milestones.length) return;
    const next = [...milestones];
    const currentMilestone = next[index];
    const targetMilestone = next[targetIndex];
    if (!currentMilestone || !targetMilestone) return;
    next[index] = targetMilestone;
    next[targetIndex] = currentMilestone;
    setMilestoneActionId(currentMilestone.id);
    try {
      await onReorderMilestones(next.map((milestone) => milestone.id));
    } catch (error) {
      setMilestoneError(error instanceof Error ? error.message : "Could not reorder milestones.");
    } finally {
      setMilestoneActionId(null);
    }
  };

  const completed = tasks.filter((task) => task.status === "COMPLETED").length;
  const toDo = tasks.filter((task) => task.status === "TODO").length;
  const inProgress = tasks.filter((task) => task.status === "IN_PROGRESS").length;
  const inReview = tasks.filter((task) => task.status === "IN_REVIEW").length;
  const progress = tasks.length ? Math.round((completed / tasks.length) * 100) : 0;
  const membership = project.members.find((member) => member.user.id === currentUserId);
  const visibleTasks = taskStatusFilter === "ALL"
    ? tasks
    : tasks.filter((task) => task.status === taskStatusFilter);
  const projectAdmins = project.members.filter((member) => member.role === "ADMIN");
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
            {task.milestone && !canManageMilestones && (
              <span className="tf-project-task-milestone-label"><Flag size={11} /> {task.milestone.name}</span>
            )}
            {canManageMilestones && (
              <select
                className="tf-task-milestone-select"
                aria-label={`Milestone for ${task.title}`}
                value={task.milestoneId ?? ""}
                onChange={(event) => void onAssignTaskMilestone(task.id, event.target.value || null)}
              >
                <option value="">No milestone</option>
                {milestones.map((milestone) => (
                  <option key={milestone.id} value={milestone.id}>{milestone.name}</option>
                ))}
              </select>
            )}
          </div>
          <span className={`tf-status-pill task-${task.status.toLowerCase()}`}>{statusLabel(task.status)}</span>
          <span className={`tf-project-work-priority ${task.priority.toLowerCase()}`}>{task.priority}</span>
          <small className="tf-project-work-due">{task.dueDate ? formatDate(task.dueDate) : "No due date"}</small>
          <button
            className="tf-task-discuss-button"
            type="button"
            onClick={() => onOpenTaskDiscussion(task)}
            aria-label={`Open discussion for ${task.title}`}
          >
            <MessageSquare size={13} /> Discuss
          </button>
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
        <button type="button" role="tab" aria-selected={activeTab === "teams"} className={activeTab === "teams" ? "active" : ""} onClick={() => setActiveTab("teams")}>
          Teams <span>{teams.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "journey"} className={activeTab === "journey" ? "active" : ""} onClick={() => setActiveTab("journey")}>
          Journey <span>{journeyEvents.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "tasks"} className={activeTab === "tasks" ? "active" : ""} onClick={() => setActiveTab("tasks")}>
          Tasks <span>{tasks.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "milestones"} className={activeTab === "milestones" ? "active" : ""} onClick={() => setActiveTab("milestones")}>
          Milestones <span>{milestones.length}</span>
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
            <form className="tf-milestone-form tf-team-form" onSubmit={submitTeam}>
              <div className="tf-milestone-form-heading">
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
                    const milestoneName = point.event.metadata?.milestoneName?.trim();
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
                        {milestoneName && <small>{milestoneName}</small>}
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
            {(["ALL", "TODO", "IN_PROGRESS", "IN_REVIEW", "COMPLETED"] as const).map((status) => (
              <button key={status} type="button" className={taskStatusFilter === status ? "active" : ""} onClick={() => setTaskStatusFilter(status)}>
                {status === "ALL" ? "All" : statusLabel(status)}
              </button>
            ))}
          </div>
          {renderTaskRows(visibleTasks)}
        </section>
      )}

      {activeTab === "milestones" && (
        <section className="tf-panel tf-project-milestones-panel">
          <div className="tf-panel-heading">
            <div>
              <h2>Project milestones</h2>
              <p>Organize work into clear stages and track each stage automatically.</p>
            </div>
            {canManageMilestones && (
              <button className="tf-primary-button tf-small-button" type="button" onClick={() => openMilestoneForm()}>
                <Plus size={14} /> Add milestone
              </button>
            )}
          </div>

          {showMilestoneForm && canManageMilestones && (
            <form className="tf-milestone-form" onSubmit={submitMilestone}>
              <div className="tf-milestone-form-heading">
                <strong>{editingMilestone ? "Edit milestone" : "New milestone"}</strong>
                <button type="button" className="tf-modal-close" aria-label="Close milestone form" onClick={closeMilestoneForm} disabled={savingMilestone}>
                  <X size={15} />
                </button>
              </div>
              <label htmlFor="tf-milestone-name">Name</label>
              <input id="tf-milestone-name" value={milestoneName} onChange={(event) => setMilestoneName(event.target.value)} maxLength={100} placeholder="e.g. Backend development" required />
              <label htmlFor="tf-milestone-description">Description <span>Optional</span></label>
              <textarea id="tf-milestone-description" value={milestoneDescription} onChange={(event) => setMilestoneDescription(event.target.value)} maxLength={2000} rows={2} placeholder="What belongs in this stage?" />
              {milestoneError && <p className="tf-form-error">{milestoneError}</p>}
              <div className="tf-modal-actions">
                <button type="button" className="tf-secondary-button" onClick={closeMilestoneForm} disabled={savingMilestone}>Cancel</button>
                <button type="submit" className="tf-primary-button" disabled={savingMilestone}>{savingMilestone ? "Saving…" : editingMilestone ? "Save changes" : "Create milestone"}</button>
              </div>
            </form>
          )}

          {!showMilestoneForm && milestoneError && <p className="tf-form-error">{milestoneError}</p>}

          {milestones.length === 0 ? (
            <div className="tf-project-empty">
              <Flag size={20} />
              <strong>No milestones yet</strong>
              <span>{canManageMilestones ? "Create stages such as Backend, Frontend, Testing and Deployment." : "Milestones created by project managers will appear here."}</span>
            </div>
          ) : (
            <div className="tf-project-milestone-list">
              {milestones.map((milestone, index) => (
                <article className="tf-project-milestone-row" key={milestone.id}>
                  <span className="tf-project-milestone-number">{String(index + 1).padStart(2, "0")}</span>
                  <div className="tf-project-milestone-main">
                    <div className="tf-project-milestone-title">
                      <strong>{milestone.name}</strong>
                      <span>{milestone.progress}%</span>
                    </div>
                    {milestone.description && <p>{milestone.description}</p>}
                    <div className="tf-project-progress-track"><span style={{ width: `${milestone.progress}%` }} /></div>
                    <small>{milestone.completedTaskCount} of {milestone.taskCount} tasks completed · Created by {milestone.createdBy.name}</small>
                  </div>
                  {canManageMilestones && (
                    <div className="tf-project-milestone-actions">
                      <button type="button" aria-label={`Move ${milestone.name} up`} title="Move up" disabled={index === 0 || milestoneActionId === milestone.id} onClick={() => void moveMilestone(index, -1)}><ChevronUp size={14} /></button>
                      <button type="button" aria-label={`Move ${milestone.name} down`} title="Move down" disabled={index === milestones.length - 1 || milestoneActionId === milestone.id} onClick={() => void moveMilestone(index, 1)}><ChevronDown size={14} /></button>
                      <button type="button" aria-label={`Edit ${milestone.name}`} title="Edit" onClick={() => openMilestoneForm(milestone)}><Pencil size={14} /></button>
                      <button type="button" aria-label={`Delete ${milestone.name}`} title="Delete" className="danger" disabled={milestoneActionId === milestone.id} onClick={() => void deleteMilestone(milestone)}><Trash2 size={14} /></button>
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
