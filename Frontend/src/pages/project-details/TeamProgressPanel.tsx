import { useMemo } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Flag,
  Users,
} from "lucide-react";
import {
  Avatar,
  type ProjectFeature,
  type ProjectTeam,
  type ProjectTask,
} from "../projects/Projects";
import { formatDate } from "../projects/projectUtils";
import "./TeamProgressPanel.css";

interface TeamProgressPanelProps {
  teams: ProjectTeam[];
  features: ProjectFeature[];
  tasks: ProjectTask[];
  teamsLoading: boolean;
  teamsError: string;
  onRefreshTeams: () => Promise<void>;
  onViewTeamTasks: (teamId: string) => void;
  onViewProjectTasks: () => void;
}

type TaskStatus = ProjectTask["status"];

interface FeatureProgress {
  feature: ProjectFeature;
  totalTasks: number;
  completedTasks: number;
  progress: number;
}

const STATUS_META: { status: TaskStatus; label: string; className: string }[] = [
  { status: "TODO", label: "To do", className: "todo" },
  { status: "IN_PROGRESS", label: "In progress", className: "progress" },
  { status: "IN_REVIEW", label: "In review", className: "review" },
  { status: "COMPLETED", label: "Completed", className: "completed" },
];

function getTodayKey() {
  const today = new Date();
  return [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
}

function isOverdue(task: ProjectTask, todayKey: string) {
  if (!task.dueDate || task.status === "COMPLETED") return false;
  const dueDate = new Date(task.dueDate);
  if (!Number.isFinite(dueDate.getTime())) return false;
  return task.dueDate.slice(0, 10) < todayKey;
}

function countStatus(tasks: ProjectTask[], status: TaskStatus) {
  return tasks.filter((task) => task.status === status).length;
}

export default function TeamProgressPanel({
  teams,
  features,
  tasks,
  teamsLoading,
  teamsError,
  onRefreshTeams,
  onViewTeamTasks,
  onViewProjectTasks,
}: TeamProgressPanelProps) {
  const todayKey = getTodayKey();

  const featureProgress = useMemo<FeatureProgress[]>(() => features.map((feature) => {
    const featureTasks = tasks.filter((task) => task.featureId === feature.id);
    const completedTasks = featureTasks.filter((task) => task.status === "COMPLETED").length;
    return {
      feature,
      totalTasks: featureTasks.length,
      completedTasks,
      progress: featureTasks.length ? Math.round((completedTasks / featureTasks.length) * 100) : 0,
    };
  }), [features, tasks]);

  const teamSummaries = useMemo(() => teams.map((team) => {
    const teamTasks = tasks.filter((task) => task.teamId === team.id);
    const ownedFeatures = featureProgress.filter((item) => item.feature.teamId === team.id);
    const plannedFeatures = ownedFeatures.filter((item) => item.totalTasks > 0);
    const overdueTasks = teamTasks.filter((task) => isOverdue(task, todayKey));
    const activeTasks = teamTasks.filter((task) => task.status !== "COMPLETED");
    const unassignedTasks = activeTasks.filter((task) => !task.assignedTo);
    const priorityTasks = activeTasks.filter((task) => task.priority === "HIGH" || task.priority === "URGENT");
    const memberLoads = team.members.map((member) => {
      const memberTasks = activeTasks.filter((task) => task.assignedTo?.id === member.userId);
      return {
        member,
        activeTasks: memberTasks.length,
        overdueTasks: memberTasks.filter((task) => isOverdue(task, todayKey)).length,
      };
    }).sort((a, b) => b.activeTasks - a.activeTasks || a.member.user.name.localeCompare(b.member.user.name));
    const rosterIds = new Set(team.members.map((member) => member.userId));
    const assignedOutsideRoster = activeTasks.filter((task) => task.assignedTo && !rosterIds.has(task.assignedTo.id)).length;

    return {
      team,
      teamTasks,
      ownedFeatures,
      plannedFeatures,
      averageFeatureProgress: plannedFeatures.length
        ? Math.round(plannedFeatures.reduce((sum, item) => sum + item.progress, 0) / plannedFeatures.length)
        : null,
      activeTasks,
      overdueTasks,
      unassignedTasks,
      priorityTasks,
      memberLoads,
      assignedOutsideRoster,
      todo: countStatus(teamTasks, "TODO"),
      inProgress: countStatus(teamTasks, "IN_PROGRESS"),
      inReview: countStatus(teamTasks, "IN_REVIEW"),
      completed: countStatus(teamTasks, "COMPLETED"),
    };
  }), [teams, tasks, featureProgress, todayKey]);

  const teamTaskCount = tasks.filter((task) => Boolean(task.teamId)).length;
  const teamOwnedFeatureCount = featureProgress.filter((item) => Boolean(item.feature.teamId)).length;
  const allPlannedTeamFeatures = featureProgress.filter((item) => item.feature.teamId && item.totalTasks > 0);
  const overallFeatureProgress = allPlannedTeamFeatures.length
    ? Math.round(allPlannedTeamFeatures.reduce((sum, item) => sum + item.progress, 0) / allPlannedTeamFeatures.length)
    : null;
  const overdueCount = tasks.filter((task) => isOverdue(task, todayKey)).length;
  const reviewCount = countStatus(tasks, "IN_REVIEW");
  const projectWideTasks = tasks.filter((task) => !task.teamId);
  const projectWideFeatures = featureProgress.filter((item) => !item.feature.teamId);

  return (
    <div className="tf-team-progress">
      <div className="tf-team-progress-heading">
        <div>
          <span className="tf-team-progress-eyebrow">DELIVERY INTELLIGENCE</span>
          <h2>Team progress</h2>
          <p>See Feature ownership, team delivery and workload in one place.</p>
        </div>
        <span className="tf-team-progress-scope">{teams.length} teams · {features.length} Features · {tasks.length} tasks</span>
      </div>

      <div className="tf-team-progress-kpis">
        <article className="tf-team-progress-kpi">
          <span className="tf-team-progress-kpi-icon"><Users size={16} /></span>
          <div><small>Project teams</small><strong>{teams.length}</strong></div>
        </article>
        <article className="tf-team-progress-kpi">
          <span className="tf-team-progress-kpi-icon"><Flag size={16} /></span>
          <div><small>Team-owned Features</small><strong>{teamOwnedFeatureCount}</strong></div>
        </article>
        <article className="tf-team-progress-kpi">
          <span className="tf-team-progress-kpi-icon"><ClipboardList size={16} /></span>
          <div><small>Team-assigned tasks</small><strong>{teamTaskCount}</strong></div>
        </article>
        <article className="tf-team-progress-kpi is-attention">
          <span className="tf-team-progress-kpi-icon"><CalendarClock size={16} /></span>
          <div><small>Overdue open tasks</small><strong>{overdueCount}</strong></div>
        </article>
      </div>

      <section className="tf-panel tf-team-progress-portfolio">
        <div className="tf-panel-heading">
          <div>
            <h2>Delivery snapshot</h2>
            <p>Feature progress is averaged per deliverable, not weighted by task volume.</p>
          </div>
          <strong className="tf-team-progress-average">{overallFeatureProgress === null ? "—" : overallFeatureProgress + "%"}</strong>
        </div>
        <div className="tf-team-progress-portfolio-track">
          <span style={{ width: (overallFeatureProgress ?? 0) + "%" }} />
        </div>
        <div className="tf-team-progress-portfolio-meta">
          <span>{allPlannedTeamFeatures.length} team-owned Features with tasks</span>
          <span>{featureProgress.filter((item) => item.feature.teamId && item.totalTasks === 0).length} without tasks yet</span>
          <span>{reviewCount} awaiting review</span>
        </div>
      </section>

      {teamsLoading && teams.length === 0 ? (
        <section className="tf-panel tf-team-progress-empty">
          <span className="tf-team-progress-loading-dot" />
          <strong>Loading project teams</strong>
          <p>Team delivery will appear here as soon as the roster is available.</p>
        </section>
      ) : teamsError && teams.length === 0 ? (
        <section className="tf-panel tf-team-progress-empty">
          <AlertCircle size={20} />
          <strong>Team progress is unavailable</strong>
          <p>{teamsError}</p>
          <button className="tf-secondary-button tf-small-button" type="button" onClick={() => void onRefreshTeams()}>
            Retry loading teams
          </button>
        </section>
      ) : teams.length === 0 ? (
        <section className="tf-panel tf-team-progress-empty">
          <Users size={21} />
          <strong>No teams in this project yet</strong>
          <p>Create teams and assign Features to establish clear delivery ownership.</p>
        </section>
      ) : (
        <div className="tf-team-progress-grid">
          {teamSummaries.map((summary) => (
            <article className="tf-panel tf-team-progress-card" key={summary.team.id}>
              <div className="tf-team-progress-card-heading">
                <div className="tf-team-progress-team-mark"><Users size={17} /></div>
                <div className="tf-team-progress-team-title">
                  <h3>{summary.team.name}</h3>
                  <p>{summary.team.lead?.name ? "Lead: " + summary.team.lead.name : "Team lead not assigned"} · {summary.team.members.length} members</p>
                </div>
                <span className="tf-team-progress-team-feature-count">{summary.ownedFeatures.length} Features</span>
              </div>

              {summary.team.description && <p className="tf-team-progress-team-description">{summary.team.description}</p>}

              <div className="tf-team-progress-card-metrics">
                <div>
                  <small>Avg. Feature progress</small>
                  <strong>{summary.averageFeatureProgress === null ? "—" : summary.averageFeatureProgress + "%"}</strong>
                </div>
                <div>
                  <small>Active tasks</small>
                  <strong>{summary.activeTasks.length}</strong>
                </div>
                <div className={summary.overdueTasks.length ? "has-alert" : ""}>
                  <small>Overdue</small>
                  <strong>{summary.overdueTasks.length}</strong>
                </div>
                <div>
                  <small>In review</small>
                  <strong>{summary.inReview}</strong>
                </div>
              </div>

              <div className="tf-team-progress-section">
                <div className="tf-team-progress-section-heading">
                  <strong>Owned Features</strong>
                  <span>{summary.plannedFeatures.length} tracked · {summary.ownedFeatures.length} total</span>
                </div>
                {summary.ownedFeatures.length === 0 ? (
                  <p className="tf-team-progress-muted">No Features are owned by this team yet.</p>
                ) : (
                  <div className="tf-team-progress-feature-list">
                    {summary.ownedFeatures.map((item) => (
                      <div className="tf-team-progress-feature" key={item.feature.id}>
                        <div className="tf-team-progress-feature-top">
                          <strong>{item.feature.name}</strong>
                          <span>{item.totalTasks ? item.progress + "%" : "Not scoped"}</span>
                        </div>
                        <div className="tf-team-progress-feature-track">
                          <span style={{ width: item.progress + "%" }} />
                        </div>
                        <small>
                          {item.totalTasks
                            ? item.completedTasks + " of " + item.totalTasks + " tasks complete across contributing teams"
                            : "No tasks linked to this Feature yet"}
                        </small>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="tf-team-progress-section">
                <div className="tf-team-progress-section-heading">
                  <strong>Task flow</strong>
                  <span>{summary.teamTasks.length} tasks</span>
                </div>
                <div className="tf-team-progress-status-track" aria-label="Team task status distribution">
                  {STATUS_META.map((status) => (
                    <span
                      key={status.status}
                      className={status.className}
                      style={{ width: (summary.teamTasks.length ? (countStatus(summary.teamTasks, status.status) / summary.teamTasks.length) * 100 : 0) + "%" }}
                    />
                  ))}
                </div>
                <div className="tf-team-progress-status-legend">
                  {STATUS_META.map((status) => (
                    <span key={status.status}><i className={status.className} />{status.label} <b>{countStatus(summary.teamTasks, status.status)}</b></span>
                  ))}
                </div>
              </div>

              <div className="tf-team-progress-section">
                <div className="tf-team-progress-section-heading">
                  <strong>Member workload</strong>
                  <span>Open assigned tasks</span>
                </div>
                {summary.memberLoads.length === 0 ? (
                  <p className="tf-team-progress-muted">No team members have been added yet.</p>
                ) : (
                  <div className="tf-team-progress-member-list">
                    {summary.memberLoads.map((load) => (
                      <div className="tf-team-progress-member" key={load.member.userId}>
                        <Avatar user={load.member.user} size="sm" />
                        <span className="tf-team-progress-member-name">{load.member.user.name}</span>
                        <span className="tf-team-progress-member-bar">
                          <i style={{ width: (summary.activeTasks.length ? (load.activeTasks / summary.activeTasks.length) * 100 : 0) + "%" }} />
                        </span>
                        <b>{load.activeTasks}</b>
                        {load.overdueTasks > 0 && <small>{load.overdueTasks} late</small>}
                      </div>
                    ))}
                  </div>
                )}
                {summary.unassignedTasks.length > 0 && (
                  <p className="tf-team-progress-unassigned">{summary.unassignedTasks.length} open {summary.unassignedTasks.length === 1 ? "task is" : "tasks are"} unassigned.</p>
                )}
                {summary.assignedOutsideRoster > 0 && (
                  <p className="tf-team-progress-unassigned">{summary.assignedOutsideRoster} open assignments belong to people no longer on this roster.</p>
                )}
              </div>

              <div className="tf-team-progress-attention">
                {summary.overdueTasks.length > 0 && <span className="overdue">{summary.overdueTasks.length} overdue</span>}
                {summary.inReview > 0 && <span className="review">{summary.inReview} awaiting review</span>}
                {summary.priorityTasks.length > 0 && <span className="priority">{summary.priorityTasks.length} high priority</span>}
                {summary.unassignedTasks.length > 0 && <span className="unassigned">{summary.unassignedTasks.length} unassigned</span>}
                {summary.overdueTasks.length === 0 && summary.inReview === 0 && summary.priorityTasks.length === 0 && summary.unassignedTasks.length === 0 && (
                  <span className="clear"><CheckCircle2 size={12} /> No flagged work</span>
                )}
              </div>

              <div className="tf-team-progress-card-footer">
                <button className="tf-secondary-button tf-small-button" type="button" onClick={() => onViewTeamTasks(summary.team.id)}>
                  View team tasks
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {(projectWideFeatures.length > 0 || projectWideTasks.length > 0) && (
        <section className="tf-panel tf-team-progress-project-wide">
          <div className="tf-panel-heading">
            <div>
              <h2>Project-wide work</h2>
              <p>Work that is intentionally not assigned to a single team stays visible here.</p>
            </div>
            <span className="tf-count-pill">{projectWideFeatures.length} Features · {projectWideTasks.length} tasks</span>
          </div>
          <div className="tf-team-progress-project-wide-grid">
            {projectWideFeatures.length > 0 && (
              <div>
                <strong className="tf-team-progress-subheading">Project-wide Features</strong>
                {projectWideFeatures.map((item) => (
                  <div className="tf-team-progress-feature" key={item.feature.id}>
                    <div className="tf-team-progress-feature-top">
                      <strong>{item.feature.name}</strong>
                      <span>{item.totalTasks ? item.progress + "%" : "Not scoped"}</span>
                    </div>
                    <div className="tf-team-progress-feature-track"><span style={{ width: item.progress + "%" }} /></div>
                    <small>{item.completedTasks} of {item.totalTasks} tasks complete</small>
                  </div>
                ))}
              </div>
            )}
            {projectWideTasks.length > 0 && (
              <div>
                <strong className="tf-team-progress-subheading">Tasks without a working team</strong>
                <div className="tf-team-progress-unowned-list">
                  {projectWideTasks.slice(0, 5).map((task) => (
                    <div key={task.id}>
                      <span className="tf-team-progress-unowned-title">{task.title}</span>
                      <span className={"tf-team-progress-unowned-status " + task.status.toLowerCase()}>{task.status.replaceAll("_", " ").toLowerCase()}</span>
                      <small>{task.dueDate ? "Due " + formatDate(task.dueDate) : "No due date"}</small>
                    </div>
                  ))}
                </div>
                {projectWideTasks.length > 5 && <small className="tf-team-progress-muted">{projectWideTasks.length - 5} more project-wide tasks</small>}
                <button className="tf-panel-link" type="button" onClick={onViewProjectTasks}>View all project tasks</button>
              </div>
            )}
          </div>
        </section>
      )}

      <p className="tf-team-progress-method-note">
        Teams are not ranked by task count. Feature ownership measures deliverable accountability; task assignment measures each team’s contribution and workload.
      </p>
    </div>
  );
}
