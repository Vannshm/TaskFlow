import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import type { FormEvent } from "react";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bell,
  CalendarDays,
  CheckCircle2,
  Clock3,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  Inbox,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Mail,
  MessageSquare,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  UserRound,
  Users,
  UserPlus,
  X,
} from "lucide-react";
import logo from "../../assets/taskflow-logo.png";
import "./DashboardPage.css";
import Projects, { Avatar, type Project, type ProjectFeature, type ProjectTeam, type ProjectTask as ProjectWorkspaceTask, type ProjectUpdatePayload, type User } from "../projects/Projects";
import { formatDate, statusLabel } from "../projects/projectUtils";
import ProjectDetailsPage from "../project-details/ProjectDetailsPage";
import ProfilePage from "../profile/ProfilePage";
import SettingsPage, { type WorkspacePreferences } from "../settings/SettingsPage";
import TaskCommentsDialog from "../../components/TaskCommentsDialog";
import InviteMemberDialog, {
  type CreateInvitationPayload,
  type InviteCandidate,
} from "../../components/InviteMemberDialog";
import TaskWorkflowActions, { type TaskWorkflowAction } from "../../components/TaskWorkflowActions";
import TaskReviewDialog from "../../components/TaskReviewDialog";
import { apiRequest, clearApiCache } from "../../lib/apiClient";

interface DashboardSummary {
  projects: { total: number; active: number; completed: number; archived: number };
  tasks: {
    total: number;
    todo: number;
    inProgress: number;
    inReview: number;
    completed: number;
    overdue: number;
  };
}

interface Task {
  id: string;
  title: string;
  description: string | null;
  status: "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "COMPLETED";
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  reviewFeedback: string | null;
  submittedForReviewAt: string | null;
  reviewedAt: string | null;
  reviewedBy: Pick<User, "id" | "name" | "avatarUrl"> | null;
  workflowPermissions: { canStart: boolean; canSubmitForReview: boolean; canReview: boolean };
  project: { id: string; name: string; status: string };
}

type ProjectTask = ProjectWorkspaceTask & { createdBy: User };

interface ActivityItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  actor: User | null;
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

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
  relatedProject: { id: string; name: string } | null;
  relatedTask: { id: string; title: string; projectId: string } | null;
  relatedInvitation: {
    id: string;
    status: string;
    expiresAt: string;
    project: { id: string; name: string };
  } | null;
}

interface Invitation {
  id: string;
  status: string;
  role: "ADMIN" | "MEMBER";
  title: string;
  message: string | null;
  expiresAt: string;
  createdAt: string;
  project: { id: string; name: string; status: string; description: string | null };
  invitedBy: User;
}

interface SearchUserResult {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}

type View = "overview" | "projects" | "project" | "tasks" | "activity" | "members" | "notifications" | "invitations" | "profile" | "settings";
type TaskFilter = "ALL" | Task["status"];

interface CurrentUser extends User {
  createdAt?: string;
  updatedAt?: string;
}

const PREFERENCES_STORAGE_KEY = "taskflow.workspace-preferences.v1";
const DEFAULT_PREFERENCES: WorkspacePreferences = {
  compactLayout: false,
  reduceMotion: false,
};

function readWorkspacePreferences(): WorkspacePreferences {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;
  try {
    const stored = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!stored) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(stored) as Partial<WorkspacePreferences>;
    return {
      compactLayout: typeof parsed.compactLayout === "boolean" ? parsed.compactLayout : false,
      reduceMotion: typeof parsed.reduceMotion === "boolean" ? parsed.reduceMotion : false,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

const EMPTY_SUMMARY: DashboardSummary = {
  projects: { total: 0, active: 0, completed: 0, archived: 0 },
  tasks: { total: 0, todo: 0, inProgress: 0, inReview: 0, completed: 0, overdue: 0 },
};

const searchWorkspaceUsers = (query: string) =>
  apiRequest<SearchUserResult[]>(`/user/search?q=${encodeURIComponent(query)}`);

function timeAgo(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function readableAction(action: string) {
  return action.toLowerCase().replaceAll("_", " ");
}

function priorityLabel(priority: string) {
  return priority.charAt(0) + priority.slice(1).toLowerCase();
}

function isView(value: unknown): value is View {
  return value === "overview" || value === "projects" || value === "project" || value === "tasks" || value === "activity" ||
    value === "members" || value === "notifications" || value === "invitations" || value === "profile" || value === "settings";
}

export default function DashboardPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { projectId } = useParams<{ projectId: string }>();
  const routeView = (location.state as { dashboardView?: unknown } | null)?.dashboardView;
  // The URL and its navigation state are the source of truth for the active view.
  // Deriving this during render avoids mirroring router state with an effect.
  const view: View = location.pathname.startsWith("/projects/")
    ? "project"
    : location.pathname === "/projects"
      ? "projects"
      : location.pathname === "/profile"
        ? "profile"
        : location.pathname === "/settings"
          ? "settings"
          : isView(routeView) && routeView !== "projects" && routeView !== "project" && routeView !== "profile" && routeView !== "settings"
            ? routeView
            : "overview";
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [summary, setSummary] = useState<DashboardSummary>(EMPTY_SUMMARY);
  const [projects, setProjects] = useState<Project[]>([]);
  const selectedProject = projects.find((project) => project.id === projectId) || null;
  // "tasks" is intentionally the personal assigned-to-me feed.
  // "projectTasks" contains every task in every project the user belongs to.
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projectTasks, setProjectTasks] = useState<ProjectTask[]>([]);
  const [projectFeatures, setProjectFeatures] = useState<ProjectFeature[]>([]);
  const [projectFeaturesProjectId, setProjectFeaturesProjectId] = useState<string | null>(null);
  const [projectTeams, setProjectTeams] = useState<ProjectTeam[]>([]);
  const [projectTeamsProjectId, setProjectTeamsProjectId] = useState<string | null>(null);
  const [projectTeamsRefreshing, setProjectTeamsRefreshing] = useState(false);
  const [projectTeamsError, setProjectTeamsError] = useState("");
  const [taskFeatures, setTaskFeatures] = useState<ProjectFeature[]>([]);
  const [taskTeams, setTaskTeams] = useState<ProjectTeam[]>([]);
  const [taskDataProjectId, setTaskDataProjectId] = useState<string | null>(null);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [projectJourney, setProjectJourney] = useState<ProjectJourneyEvent[]>([]);
  const [projectJourneyProjectId, setProjectJourneyProjectId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pageError, setPageError] = useState("");
  const [sectionErrors, setSectionErrors] = useState<string[]>([]);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [preferences, setPreferences] = useState<WorkspacePreferences>(readWorkspacePreferences);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchUsers, setSearchUsers] = useState<SearchUserResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const updateSearchQuery = (nextQuery: string) => {
    setSearchQuery(nextQuery);
    setSearchUsers([]);
    setSearchLoading(false);
  };

  const [projectTab, setProjectTab] = useState<"projects" | "members">("projects");
  const [taskFilter, setTaskFilter] = useState<TaskFilter>("ALL");
  const [taskScope, setTaskScope] = useState<"PROJECT" | "MINE">("PROJECT");
  const [taskProjectFilter, setTaskProjectFilter] = useState("ALL");
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [creatingProject, setCreatingProject] = useState(false);
  const [projectFormError, setProjectFormError] = useState("");
  const [showCreateTask, setShowCreateTask] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskProjectId, setTaskProjectId] = useState("");
  const [taskFeatureId, setTaskFeatureId] = useState("");
  const [taskTeamId, setTaskTeamId] = useState("");
  const [taskPriority, setTaskPriority] = useState<Task["priority"]>("MEDIUM");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [taskAssigneeId, setTaskAssigneeId] = useState("");
  const [creatingTask, setCreatingTask] = useState(false);
  const [taskFormError, setTaskFormError] = useState("");
  const [pageNotice, setPageNotice] = useState("");
  const [workflowActionTaskId, setWorkflowActionTaskId] = useState<string | null>(null);
  const [reviewTask, setReviewTask] = useState<{ id: string; title: string; projectName: string } | null>(null);
  const [reviewDialogError, setReviewDialogError] = useState("");
  const [discussionTask, setDiscussionTask] = useState<{
    id: string;
    title: string;
    projectName: string;
  } | null>(null);
  const [invitationActionId, setInvitationActionId] = useState<string | null>(null);
  const [inviteDialog, setInviteDialog] = useState<{
    project: Project;
    initialQuery?: string;
    selectedUser?: InviteCandidate;
  } | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  // Scope loaded data to its source project so switching projects cannot
  // briefly render another project's Features, teams, or activity.
  const projectFeaturesForSelectedProject = projectFeaturesProjectId === projectId ? projectFeatures : [];
  const projectTeamsForSelectedProject = projectTeamsProjectId === projectId ? projectTeams : [];
  const projectTeamsLoading =
    projectTeamsRefreshing || (view === "project" && Boolean(projectId) && projectTeamsProjectId !== projectId);
  const projectTeamsErrorForSelectedProject = projectTeamsProjectId === projectId ? projectTeamsError : "";
  const taskFeaturesForSelectedProject = taskDataProjectId === taskProjectId ? taskFeatures : [];
  const taskTeamsForSelectedProject = taskDataProjectId === taskProjectId ? taskTeams : [];
  const projectJourneyForSelectedProject = projectJourneyProjectId === projectId ? projectJourney : [];

  const loadDashboard = useCallback(async () => {
    const requests = await Promise.allSettled([
      apiRequest<User>("/auth/me"),
      apiRequest<DashboardSummary>("/dashboard/summary"),
      apiRequest<Project[]>("/project/projects"),
      apiRequest<Task[]>("/tasks/"),
      apiRequest<ProjectTask[]>("/tasks/projects"),
      apiRequest<{ totalActivities: number; activities: ActivityItem[] }>("/dashboard/recent-activity"),
      apiRequest<NotificationItem[]>("/notifications/"),
      apiRequest<{ TotalInvitations: number; invitations: Invitation[] }>("/invitation/invitations"),
    ]);
    const errors: string[] = [];
    const [userResult, summaryResult, projectResult, taskResult, projectTasksResult, activityResult, notificationResult, invitationResult] = requests;
    if (userResult.status === "fulfilled") setUser(userResult.value);
    else setPageError(userResult.reason instanceof Error ? userResult.reason.message : "Could not verify your session.");
    if (summaryResult.status === "fulfilled") setSummary(summaryResult.value);
    else errors.push("Dashboard summary could not be loaded.");
    if (projectResult.status === "fulfilled") setProjects(projectResult.value);
    else { setProjects([]); errors.push("Projects could not be loaded."); }
    if (projectTasksResult.status === "fulfilled") setProjectTasks([...projectTasksResult.value].sort((a,b) => new Date(b.updatedAt).getTime()-new Date(a.updatedAt).getTime()));
    else { setProjectTasks([]); errors.push("Project tasks could not be loaded."); }
    if (taskResult.status === "fulfilled") setTasks(taskResult.value);
    else errors.push("Your assigned tasks could not be loaded.");
    if (activityResult.status === "fulfilled") setActivities(activityResult.value.activities || []);
    else errors.push("Recent activity could not be loaded.");
    if (notificationResult.status === "fulfilled") setNotifications(notificationResult.value);
    else errors.push("Notifications could not be loaded.");
    if (invitationResult.status === "fulfilled") setInvitations(invitationResult.value.invitations || []);
    else errors.push("Invitations could not be loaded.");
    setSectionErrors(errors);
    setLoading(false);
  }, []);

  const refreshDashboard = useCallback(async () => {
    setRefreshing(true);
    clearApiCache();
    setPageError("");
    setSectionErrors([]);
    try {
      await loadDashboard();
    } finally {
      setRefreshing(false);
    }
  }, [loadDashboard]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadDashboard(), 0);
    return () => window.clearTimeout(timer);
  }, [loadDashboard]);

  // Keep the inbox current while it is open so teammates see new comments and mentions.
  useEffect(() => {
    if (view !== "notifications") return;
    let active = true;
    const refreshNotifications = async () => {
      try {
        const items = await apiRequest<NotificationItem[]>("/notifications/", { cache: "reload" });
        if (active) setNotifications(items);
      } catch {
        // Preserve the last successful inbox while the network is unavailable.
      }
    };
    void refreshNotifications();
    const intervalId = window.setInterval(() => void refreshNotifications(), 45_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [view]);

  useEffect(() => {
    if (!projectId || view !== "project") {
      return;
    }

    let cancelled = false;
    apiRequest<ProjectFeature[]>(`/feature/projects/${projectId}`)
      .then((items) => {
        if (!cancelled) {
          setProjectFeatures(items);
          setProjectFeaturesProjectId(projectId);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProjectFeatures([]);
          setProjectFeaturesProjectId(projectId);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, view]);

  useEffect(() => {
    if (!projectId || view !== "project") {
      return;
    }

    let cancelled = false;
    apiRequest<ProjectTeam[]>(`/team/projects/${projectId}`)
      .then((items) => {
        if (!cancelled) {
          setProjectTeams(items);
          setProjectTeamsError("");
          setProjectTeamsProjectId(projectId);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setProjectTeams([]);
          setProjectTeamsError(error instanceof Error ? error.message : "Could not load project teams.");
          setProjectTeamsProjectId(projectId);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, view]);

  useEffect(() => {
    if (!projectId || view !== "project") {
      return;
    }

    let cancelled = false;
    apiRequest<ProjectJourneyEvent[]>(`/activity/projects/${projectId}/journey`)
      .then((events) => {
        if (!cancelled) {
          setProjectJourney(events);
          setProjectJourneyProjectId(projectId);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProjectJourney([]);
          setProjectJourneyProjectId(projectId);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, view]);

  useEffect(() => {
    if (!showCreateTask || !taskProjectId) {
      return;
    }

    let cancelled = false;
    Promise.all([
      apiRequest<ProjectFeature[]>(`/feature/projects/${taskProjectId}`),
      apiRequest<ProjectTeam[]>(`/team/projects/${taskProjectId}`),
    ])
      .then(([featureItems, teamItems]) => {
        if (cancelled) return;
        setTaskFeatures(featureItems);
        setTaskTeams(teamItems);
        setTaskDataProjectId(taskProjectId);

        const memberTeam = teamItems.find((team) =>
          team.members.some((member) => member.userId === user?.id),
        );
        const currentMembership = projects
          .find((project) => project.id === taskProjectId)
          ?.members.find((member) => member.user.id === user?.id);
        const isProjectManager =
          currentMembership?.role === "OWNER" || currentMembership?.role === "ADMIN";
        setTaskTeamId((current) => current || (isProjectManager ? "" : memberTeam?.id || ""));
      })
      .catch((error) => {
        if (!cancelled) {
          setTaskFeatures([]);
          setTaskTeams([]);
          setTaskDataProjectId(taskProjectId);
          setTaskFormError(error instanceof Error ? error.message : "Could not load Features and teams.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [showCreateTask, taskProjectId, user?.id, projects]);

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
        searchInputRef.current?.focus();
      }
      if (event.key === "Escape") setSearchOpen(false);
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  useEffect(() => {
    const query = searchQuery.trim();
    if (query.length < 2) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      try {
        const result = await apiRequest<SearchUserResult[]>(`/user/search?q=${encodeURIComponent(query)}`);
        if (!cancelled) setSearchUsers(result);
      } catch {
        if (!cancelled) setSearchUsers([]);
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  const matchingProjects = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return query.length >= 2 ? projects.filter((project) => project.name.toLowerCase().includes(query)).slice(0, 5) : [];
  }, [projects, searchQuery]);

  const matchingTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return query.length >= 2
      ? projectTasks
          .filter((task) => `${task.title} ${task.project.name}`.toLowerCase().includes(query))
          .slice(0, 5)
      : [];
  }, [projectTasks, searchQuery]);

  const collaborators = useMemo(() => {
    const people = new Map<string, { user: User; projectNames: Set<string> }>();
    projects.forEach((project) => {
      project.members?.forEach((member) => {
        if (member.user.id === user?.id) return;
        const existing = people.get(member.user.id);
        if (existing) existing.projectNames.add(project.name);
        else people.set(member.user.id, { user: member.user, projectNames: new Set([project.name]) });
      });
    });
    return Array.from(people.values()).sort((a, b) => a.user.name.localeCompare(b.user.name));
  }, [projects, user?.id]);

  // Project managers can create project-wide work. Team members can also
  // create tasks inside the teams they belong to in the currently open project.
  const activeProjects = useMemo(
    () => projects.filter((project) => project.status === "ACTIVE"),
    [projects],
  );
  const selectedUserTeams = useMemo(
    () => projectTeamsForSelectedProject.filter((team) => team.members.some((member) => member.userId === user?.id)),
    [projectTeamsForSelectedProject, user?.id],
  );
  const taskCreationProjects = useMemo(
    () => activeProjects.filter((project) =>
      project.members.some(
        (member) =>
          member.user.id === user?.id &&
          (
            member.role === "OWNER" ||
            member.role === "ADMIN" ||
            (project.id === projectId && selectedUserTeams.length > 0)
          ),
      ),
    ),
    [activeProjects, user?.id, projectId, selectedUserTeams.length],
  );
  const canCreateTask = taskCreationProjects.length > 0;
  const selectedTaskProject = taskCreationProjects.find((project) => project.id === taskProjectId);
  const selectedTaskProjectMembership = selectedTaskProject?.members.find((member) => member.user.id === user?.id);
  const canManageTaskProject = selectedTaskProjectMembership?.role === "OWNER" || selectedTaskProjectMembership?.role === "ADMIN";
  const availableTaskTeams = canManageTaskProject
    ? taskTeamsForSelectedProject
    : taskTeamsForSelectedProject.filter((team) => team.members.some((member) => member.userId === user?.id));
  const selectedTaskTeam = taskTeamId && taskTeamId !== "__none__"
    ? availableTaskTeams.find((team) => team.id === taskTeamId)
    : undefined;
  const taskAssigneeOptions = selectedTaskTeam
    ? selectedTaskTeam.members.map((member) => ({ user: member.user, role: member.projectRole }))
    : selectedTaskProject?.members || [];
  const selectedProjectTasks = useMemo(
    () => projectTasks.filter((task) => task.project.id === projectId),
    [projectTasks, projectId],
  );
  const selectedProjectMembership = selectedProject?.members.find((member) => member.user.id === user?.id);
  const canCreateTaskInSelectedProject = selectedProject?.status === "ACTIVE" &&
    (
      selectedProjectMembership?.role === "OWNER" ||
      selectedProjectMembership?.role === "ADMIN" ||
      selectedUserTeams.length > 0
    );
  const canInviteSelectedProject = selectedProject?.status === "ACTIVE" &&
    (selectedProjectMembership?.role === "OWNER" || selectedProjectMembership?.role === "ADMIN");

  const visibleProjectTasks = useMemo(
    () => projectTasks.filter((task) =>
      taskProjectFilter === "ALL" || task.project.id === taskProjectFilter,
    ),
    [projectTasks, taskProjectFilter],
  );

  const filteredProjectTasks = useMemo(
    () => visibleProjectTasks.filter((task) =>
      taskFilter === "ALL" || task.status === taskFilter,
    ),
    [visibleProjectTasks, taskFilter],
  );

  const filteredMyTasks = useMemo(
    () => tasks.filter((task) => taskFilter === "ALL" || task.status === taskFilter),
    [tasks, taskFilter],
  );

  const weeklyProgress = useMemo(() => {
    const today = new Date();
    const mondayOffset = (today.getDay() + 6) % 7;
    const monday = new Date(today);
    monday.setHours(0, 0, 0, 0);
    monday.setDate(today.getDate() - mondayOffset);

    return Array.from({ length: 5 }, (_, index) => {
      const date = new Date(monday);
      date.setDate(monday.getDate() + index);
      const dateKey = date.toDateString();
      const count = projectTasks.filter((task) => task.status === "COMPLETED" && new Date(task.updatedAt).toDateString() === dateKey).length;
      return { label: date.toLocaleDateString(undefined, { weekday: "short" }), count, date };
    });
  }, [projectTasks]);

  const maxWeeklyCount = Math.max(1, ...weeklyProgress.map((day) => day.count));
  const completedThisWeek = weeklyProgress.reduce((total, day) => total + day.count, 0);
  const unreadNotifications = notifications.filter((item) => !item.readAt).length;
  const upcomingTasks = projectTasks.filter((task) => {
    if (!task.dueDate || task.status === "COMPLETED") return false;
    const due = new Date(task.dueDate);
    const now = new Date();
    const end = new Date(now);
    end.setDate(now.getDate() + 7);
    return due >= new Date(now.getFullYear(), now.getMonth(), now.getDate()) && due <= end;
  });

  const taskStatusRows = [
    { label: "To do", count: summary.tasks.todo, key: "todo" },
    { label: "In progress", count: summary.tasks.inProgress, key: "progress" },
    { label: "In review", count: summary.tasks.inReview, key: "review" },
    { label: "Completed", count: summary.tasks.completed, key: "completed" },
  ];
  const pageCopy: Record<View, { title: string; description: string }> = {
    overview: { title: "Overview", description: "A clear view of what’s moving across your workspace." },
    projects: { title: "Projects", description: "The workspaces you’re part of, all in one place." },
    project: { title: selectedProject?.name || "Project workspace", description: selectedProject?.description || "Project overview, tasks and members." },
    tasks: { title: "Tasks", description: "Shared project work and the tasks assigned directly to you." },
    activity: { title: "Activity", description: "The latest updates recorded across your projects." },
    members: { title: "Members", description: "People collaborating with you across TaskFlow." },
    notifications: { title: "Notifications", description: "Updates and reminders from your workspace." },
    invitations: { title: "Invitations", description: "Project invitations waiting for your response." },
    profile: { title: "My profile", description: "Manage the personal information your teammates see." },
    settings: { title: "Settings", description: "Manage your account security and workspace preferences." },
  };

  const openView = (nextView: View) => {
    if (nextView === "projects") {
      if (location.pathname !== "/projects") navigate("/projects");
    } else if (nextView === "profile" || nextView === "settings") {
      if (location.pathname !== `/${nextView}`) navigate(`/${nextView}`);
    } else {
      navigate("/dashboard", { state: { dashboardView: nextView } });
    }
    setMobileNavOpen(false);
    setSearchOpen(false);
  };

  const handlePreferenceChange = (key: keyof WorkspacePreferences, value: boolean) => {
    const nextPreferences = { ...preferences, [key]: value };
    setPreferences(nextPreferences);
    try {
      window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(nextPreferences));
    } catch {
      // The preference still applies for this session when browser storage is unavailable.
    }
  };

  const openProject = (nextProjectId: string) => {
    navigate(`/projects/${nextProjectId}`);
    setMobileNavOpen(false);
    setSearchOpen(false);
  };

  const openProjectInviteDialog = (
    selectedUser?: InviteCandidate,
    initialQuery = searchQuery,
  ) => {
    if (!selectedProject || !canInviteSelectedProject) return;
    setInviteDialog({
      project: selectedProject,
      initialQuery,
      ...(selectedUser ? { selectedUser } : {}),
    });
    setSearchOpen(false);
  };

  const openCreateTask = (preferredProjectId?: string, preferredTeamId?: string) => {
    setTaskTitle("");
    setTaskDescription("");
    setTaskProjectId(preferredProjectId && taskCreationProjects.some((project) => project.id === preferredProjectId) ? preferredProjectId : taskCreationProjects[0]?.id || "");
    setTaskPriority("MEDIUM");
    setTaskDueDate("");
    setTaskAssigneeId(preferredTeamId ? "" : user?.id || "");
    setTaskFeatureId("");
    setTaskTeamId(preferredTeamId || "");
    setTaskFormError("");
    setShowCreateTask(true);
  };

  const closeCreateTask = () => {
    if (creatingTask) return;
    setShowCreateTask(false);
    setTaskFormError("");
  };

  const handleCreateTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const normalizedTitle = taskTitle.trim();
    if (!normalizedTitle) {
      setTaskFormError("Task title is required.");
      return;
    }
    if (normalizedTitle.length > 160) {
      setTaskFormError("Task title cannot exceed 160 characters.");
      return;
    }
    if (!taskFeatureId) {
      setTaskFormError("Choose the Feature this task contributes to.");
      return;
    }
    if (!canManageTaskProject && !taskTeamId) {
      setTaskFormError("Choose one of your teams for this task.");
      return;
    }
    if (!taskProjectId || !taskCreationProjects.some((project) => project.id === taskProjectId)) {
      setTaskFormError("Choose an active project where you have access to create team work.");
      return;
    }

    const projectName = selectedTaskProject?.name || "your project";
    setCreatingTask(true);
    setTaskFormError("");
    setPageError("");
    setPageNotice("");

    try {
      await apiRequest<Task>(`/tasks/project/${taskProjectId}/tasks`, {
        method: "POST",
        body: JSON.stringify({
          title: normalizedTitle,
          description: taskDescription.trim() || undefined,
          assignedToId: taskAssigneeId || null,
          priority: taskPriority,
          dueDate: taskDueDate ? new Date(`${taskDueDate}T00:00:00.000Z`).toISOString() : null,
          featureId: taskFeatureId || null,
          teamId: taskTeamId === "__none__" ? null : taskTeamId || undefined,
        }),
      });

      setShowCreateTask(false);
      setPageNotice(`“${normalizedTitle}” was created in ${projectName}.`);
      setTaskTitle("");
      setTaskDescription("");
      setTaskDueDate("");
      setTaskTeamId("");
      setTaskFeatureId("");
      await refreshDashboard();
    } catch (error) {
      setTaskFormError(error instanceof Error ? error.message : "Could not create task.");
    } finally {
      setCreatingTask(false);
    }
  };

  const handleSendProjectInvitation = async (payload: CreateInvitationPayload) => {
    if (!inviteDialog) return;

    const targetProject = inviteDialog.project;
    await apiRequest(`/invitation/projects/${targetProject.id}/invitation`, {
      method: "POST",
      body: JSON.stringify(payload),
    });

    setInviteDialog(null);
    await refreshDashboard();
    setPageNotice(`Invitation sent for ${targetProject.name}.`);
  };

  const handleUpdateProject = async (targetProjectId: string, payload: ProjectUpdatePayload) => {
    const updatedProject = await apiRequest<Partial<Project>>(`/project/projects/${targetProjectId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    setProjects((current) => current.map((project) =>
      project.id === targetProjectId ? { ...project, ...updatedProject } : project,
    ));
    setProjectTasks((current) => current.map((task) =>
      task.project.id === targetProjectId
        ? { ...task, project: { ...task.project, name: payload.name } }
        : task,
    ));
    await refreshDashboard();
    setPageNotice(`"${payload.name}" was updated successfully.`);
  };

  const handleDeleteProject = async (targetProjectId: string) => {
    await apiRequest<Project>(`/project/projects/${targetProjectId}`, { method: "DELETE" });
    setProjects((current) => current.filter((project) => project.id !== targetProjectId));
    setProjectTasks((current) => current.filter((task) => task.project.id !== targetProjectId));
    if (projectId === targetProjectId || location.pathname === `/projects/${targetProjectId}`) {
      navigate("/projects");
    }
    await refreshDashboard();
    setPageNotice("Project deleted successfully.");
  };

  const handleCreateProject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!projectName.trim()) {
      setProjectFormError("Project name is required.");
      return;
    }
    setCreatingProject(true);
    setProjectFormError("");
    try {
      await apiRequest<Project>("/project/create", {
        method: "POST",
        body: JSON.stringify({ name: projectName.trim(), description: projectDescription.trim() || undefined }),
      });
      setProjectName("");
      setProjectDescription("");
      setShowCreateProject(false);
      await refreshDashboard();
    } catch (error) {
      setProjectFormError(error instanceof Error ? error.message : "Could not create project.");
    } finally {
      setCreatingProject(false);
    }
  };

  const handleTaskWorkflowAction = useCallback(async (taskId: string, action: TaskWorkflowAction | "APPROVE" | "REQUEST_CHANGES", feedback?: string) => {
    setWorkflowActionTaskId(taskId);
    setPageError("");
    setReviewDialogError("");
    try {
      await apiRequest("/tasks/" + taskId + "/workflow", { method: "PATCH", body: JSON.stringify({ action, ...(feedback ? { feedback } : {}) }) });
      if (action === "APPROVE" || action === "REQUEST_CHANGES") setReviewTask(null);
      await refreshDashboard();
      if (projectId) {
        try {
          const events = await apiRequest<ProjectJourneyEvent[]>("/activity/projects/" + projectId + "/journey");
          setProjectJourney(events);
          setProjectJourneyProjectId(projectId);
        } catch { /* Keep current journey if refreshing it fails. */ }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not update this task.";
      if (action === "APPROVE" || action === "REQUEST_CHANGES") setReviewDialogError(message);
      else setPageError(message);
    } finally { setWorkflowActionTaskId(null); }
  }, [projectId, refreshDashboard, setReviewDialogError, setReviewTask]);
  const openTaskReview = useCallback((taskId: string, title: string, projectName: string) => {
    setReviewTask({ id: taskId, title, projectName });
    setReviewDialogError("");
  }, [setReviewDialogError, setReviewTask]);

  const handleMarkAllRead = async () => {
    try {
      await apiRequest<{ count: number }>("/notifications/readAll", { method: "PATCH" });
      setNotifications((current) => current.map((item) => ({ ...item, readAt: item.readAt || new Date().toISOString() })));
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not update notifications.");
    }
  };

  const handleMarkRead = async (notificationId: string) => {
    try {
      await apiRequest<NotificationItem>(`/notifications/${notificationId}/read`, { method: "PATCH" });
      setNotifications((current) => current.map((item) => item.id === notificationId ? { ...item, readAt: item.readAt || new Date().toISOString() } : item));
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not update notification.");
    }
  };

  const handleInvitation = async (invitationId: string, action: "accept" | "decline") => {
    setInvitationActionId(invitationId);
    try {
      await apiRequest(`/invitation/invitations/${invitationId}/${action}`, { method: "POST" });
      await refreshDashboard();
    } catch (error) {
      setPageError(error instanceof Error ? error.message : `Could not ${action} invitation.`);
    } finally {
      setInvitationActionId(null);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await apiRequest<{ message: string }>("/auth/logout-user", { method: "POST" });
      window.location.assign("/login");
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not log out.");
      setLoggingOut(false);
    }
  };

  const handleSaveProfile = async (payload: {
    name: string;
    avatarFile: File | null;
    removeAvatar: boolean;
  }) => {
    if (payload.name !== user?.name) {
      const updatedUser = await apiRequest<CurrentUser>("/user/me", {
        method: "PATCH",
        body: JSON.stringify({ name: payload.name }),
      });
      setUser(updatedUser);
    }

    if (payload.avatarFile) {
      const updatedUser = await apiRequest<CurrentUser>("/user/me/avatar", {
        method: "PUT",
        body: payload.avatarFile,
        headers: { "Content-Type": payload.avatarFile.type },
      });
      setUser(updatedUser);
    } else if (payload.removeAvatar) {
      const updatedUser = await apiRequest<CurrentUser>("/user/me/avatar", {
        method: "DELETE",
      });
      setUser(updatedUser);
    }
  };

  const handleChangePassword = async (currentPassword: string, newPassword: string) => {
    await apiRequest<unknown>("/user/me/password", {
      method: "PATCH",
      body: JSON.stringify({ opass: currentPassword, npass: newPassword }),
    });
  };

  const dashboardClassName = [
    "tf-dashboard",
    preferences.compactLayout ? "tf-pref-compact" : "",
    preferences.reduceMotion ? "tf-pref-reduce-motion" : "",
  ].filter(Boolean).join(" ");

  const closeCreateModal = () => {
    if (creatingProject) return;
    setShowCreateProject(false);
    setProjectFormError("");
  };

  if (loading) {
    return (
      <main className={`${dashboardClassName} tf-dashboard-loading`}>
        <div className="tf-loading-card">
          <span className="tf-loading-mark"><img src={logo} alt="" /></span>
          <span className="tf-loading-line" />
          <p>Preparing your workspace…</p>
        </div>
      </main>
    );
  }

  return (
    <main className={dashboardClassName}>
      <div className={`tf-app-frame ${mobileNavOpen ? "tf-mobile-nav-open" : ""}`}>
        {mobileNavOpen && <button className="tf-mobile-overlay" aria-label="Close menu" onClick={() => setMobileNavOpen(false)} />}
        <aside className="tf-rail" aria-label="Workspace shortcuts">
          <button className="tf-rail-brand" onClick={() => openView("overview")} aria-label="TaskFlow overview">
            <img src={logo} alt="TaskFlow" />
          </button>
          <div className="tf-rail-divider" />
          <nav className="tf-rail-nav" aria-label="Main sections">
            <button className={view === "overview" ? "active" : ""} onClick={() => openView("overview")} title="Overview" aria-label="Overview"><LayoutDashboard size={18} /></button>
            <button className={view === "projects" || view === "project" ? "active" : ""} onClick={() => openView("projects")} title="Projects" aria-label="Projects"><FolderKanban size={18} /></button>
            <button className={view === "tasks" ? "active" : ""} onClick={() => openView("tasks")} title="My tasks" aria-label="My tasks"><ListTodo size={18} /></button>
            <button className={view === "activity" ? "active" : ""} onClick={() => openView("activity")} title="Activity" aria-label="Activity"><Activity size={18} /></button>
            <button className={view === "members" ? "active" : ""} onClick={() => openView("members")} title="Members" aria-label="Members"><Users size={18} /></button>
            <button className={view === "invitations" ? "active" : ""} onClick={() => openView("invitations")} title="Invitations" aria-label="Invitations"><Mail size={18} />{invitations.length > 0 && <i />}</button>
            <button className={view === "notifications" ? "active" : ""} onClick={() => openView("notifications")} title="Notifications" aria-label="Notifications"><Bell size={18} />{unreadNotifications > 0 && <i />}</button>
          </nav>
          <div className="tf-rail-bottom">
            <button onClick={() => setShowCreateProject(true)} title="Create project" aria-label="Create project"><Plus size={19} /></button>
            <button className={view === "profile" ? "active" : ""} onClick={() => openView("profile")} title="My profile" aria-label="My profile"><UserRound size={17} /></button>
            <button className={view === "settings" ? "active" : ""} onClick={() => openView("settings")} title="Settings" aria-label="Settings"><Settings size={17} /></button>
            <button onClick={() => void handleLogout()} disabled={loggingOut} title="Sign out" aria-label="Sign out"><LogOut size={17} /></button>
          </div>
        </aside>

        <div className="tf-app-main">
          <header className="tf-topbar">
            <button className="tf-mobile-menu" onClick={() => setMobileNavOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
            <button className="tf-brand-wordmark" onClick={() => openView("overview")}>
              <span>TaskFlow</span>
            </button>
            <nav className="tf-top-nav" aria-label="Workspace navigation">
              {(["overview", "projects", "tasks", "activity", "members"] as View[]).map((item) => (
                <button key={item} className={(view === item || (item === "projects" && view === "project")) ? "active" : ""} onClick={() => openView(item)}>
                  {item === "overview" ? "Overview" : item === "tasks" ? "Tasks" : item === "activity" ? "Activity" : item.charAt(0).toUpperCase() + item.slice(1)}
                </button>
              ))}
            </nav>
            <div className="tf-topbar-actions">
              <div className="tf-search-wrap">
                <div className="tf-search-box">
                  <Search size={15} />
                  <input
                    ref={searchInputRef}
                    value={searchQuery}
                    onChange={(event) => { updateSearchQuery(event.target.value); setSearchOpen(true); }}
                    onFocus={() => setSearchOpen(true)}
                    onKeyDown={(event) => { if (event.key === "Escape") setSearchOpen(false); }}
                    placeholder="Search or ask TaskFlow..."
                    aria-label="Search projects, tasks and people"
                  />
                  <kbd>⌘ K</kbd>
                </div>
                {searchOpen && (searchQuery.trim().length >= 2 || canInviteSelectedProject) && (
                  <>
                    <button className="tf-search-dismiss" aria-label="Close search results" onClick={() => setSearchOpen(false)} />
                    <div className="tf-search-results">
                      {canInviteSelectedProject && (
                        <div className="tf-search-invite-cta">
                          <span><strong>Grow this project team</strong><small>Invite someone to {selectedProject?.name}</small></span>
                          <button type="button" onClick={() => openProjectInviteDialog(undefined, searchQuery.trim())}>
                            <UserPlus size={14} /> Invite member
                          </button>
                        </div>
                      )}
                      {searchQuery.trim().length < 2 ? (
                        <div className="tf-search-empty">Type at least 2 characters to search people, projects and tasks.</div>
                      ) : (
                        <>
                          {searchLoading && <div className="tf-search-empty">Searching your workspace…</div>}
                          {!searchLoading && matchingProjects.length === 0 && matchingTasks.length === 0 && searchUsers.length === 0 && <div className="tf-search-empty">No matching projects, tasks or people.</div>}
                          {matchingProjects.length > 0 && <div className="tf-search-group"><span>PROJECTS</span>{matchingProjects.map((project) => <button key={project.id} onClick={() => { openProject(project.id); updateSearchQuery(""); }}><FolderKanban size={15} /><span><strong>{project.name}</strong><small>Open project workspace</small></span></button>)}</div>}
                          {matchingTasks.length > 0 && <div className="tf-search-group"><span>TASKS</span>{matchingTasks.map((task) => <button key={task.id} onClick={() => { setTaskScope("PROJECT"); setTaskProjectFilter(task.project.id); setTaskFilter("ALL"); openView("tasks"); updateSearchQuery(""); }}><ListTodo size={15} /><span><strong>{task.title}</strong><small>{task.project.name}</small></span></button>)}</div>}
                          {searchUsers.length > 0 && <div className="tf-search-group"><span>PEOPLE</span>{searchUsers.map((person) => {
                            const alreadyInProject = selectedProject?.members.some((member) => member.user.id === person.id);
                            return (
                              <button
                                key={person.id}
                                type="button"
                                disabled={Boolean(canInviteSelectedProject && alreadyInProject)}
                                onClick={() => {
                                  if (canInviteSelectedProject && !alreadyInProject) {
                                    openProjectInviteDialog(person, searchQuery.trim());
                                  } else {
                                    void navigator.clipboard?.writeText(person.id);
                                    openView("members");
                                  }
                                }}
                                title={alreadyInProject ? "Already a member of this project" : canInviteSelectedProject ? "Select this person to invite" : "Copy user ID"}
                              >
                                <Users size={15} />
                                <span><strong>{person.name}</strong><small>{person.email} · {alreadyInProject ? "Already in this project" : canInviteSelectedProject ? "Select to invite" : "copy user ID"}</small></span>
                                {canInviteSelectedProject && !alreadyInProject && <UserPlus size={14} />}
                              </button>
                            );
                          })}</div>}
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
              <button className="tf-top-icon" onClick={() => void refreshDashboard()} disabled={refreshing} aria-label="Refresh dashboard" title="Refresh"><RefreshCw size={16} className={refreshing ? "tf-spin" : ""} /></button>
              <button className="tf-top-icon tf-bell-button" onClick={() => openView("notifications")} aria-label="Open notifications" title="Notifications"><Bell size={17} />{unreadNotifications > 0 && <i />}</button>
              <button className="tf-user-chip tf-user-chip-button" type="button" title={user?.email || "TaskFlow account"} onClick={() => openView("profile")} aria-label="Open your profile">
                {user ? <Avatar user={user} /> : <span className="tf-avatar">TF</span>}
                <span>{user?.name?.split(" ")[0] || "Account"}</span>
                <ChevronDown size={14} />
              </button>
            </div>
          </header>

          <div className="tf-content">
            <div className="tf-page-heading">
              <div>
                <div className="tf-eyebrow"><span /> WORKSPACE</div>
                <h1>{pageCopy[view].title}</h1>
                <p>{view === "overview" && user?.name ? `Welcome back, ${user.name.split(" ")[0]}. ` : ""}{pageCopy[view].description}</p>
                {view === "project" && selectedProject && <span className="tf-project-context-meta">{statusLabel(selectedProject.status)} · {selectedProject.members.length} members · selected project workspace</span>}
              </div>
              <div className="tf-heading-actions">
                <button className="tf-secondary-button" onClick={() => void refreshDashboard()} disabled={refreshing}>
                  <RefreshCw size={15} className={refreshing ? "tf-spin" : ""} /> {refreshing ? "Refreshing" : "Refresh"}
                </button>
                {view !== "project" && view !== "profile" && view !== "settings" && canCreateTask && <button className="tf-primary-button" onClick={() => openCreateTask()}><Plus size={16} /> New task</button>}
                {view !== "profile" && view !== "settings" && <button className="tf-secondary-button" onClick={() => setShowCreateProject(true)}><FolderKanban size={15} /> New project</button>}
              </div>
            </div>

            {pageError && <div className="tf-alert"><AlertCircle size={16} /><span>{pageError}</span><button onClick={() => setPageError("")} aria-label="Dismiss error"><X size={15} /></button></div>}
            {pageNotice && <div className="tf-success-alert" role="status"><CheckCircle2 size={16} /><span>{pageNotice}</span><button onClick={() => setPageNotice("")} aria-label="Dismiss message"><X size={15} /></button></div>}
            {sectionErrors.length > 0 && <div className="tf-soft-alert"><AlertCircle size={15} /><span>Some workspace information is unavailable: {sectionErrors.join(" ")}</span></div>}

            {view === "overview" && (
              <div className="tf-overview-grid">
                <div className="tf-overview-primary">
                  <section className="tf-metric-grid" aria-label="Workspace statistics">
                    <article className="tf-metric-card">
                      <div className="tf-metric-top"><span className="tf-metric-icon blue"><CheckCircle2 size={17} /></span><span>Tasks completed</span></div>
                      <strong>{summary.tasks.completed}</strong>
                      <small><b>{summary.tasks.total}</b> tasks across your projects</small>
                    </article>
                    <article className="tf-metric-card">
                      <div className="tf-metric-top"><span className="tf-metric-icon violet"><Users size={17} /></span><span>Collaborators</span></div>
                      <strong>{collaborators.length}</strong>
                      <small>People in your project teams</small>
                    </article>
                    <article className="tf-metric-card">
                      <div className="tf-metric-top"><span className="tf-metric-icon amber"><CalendarDays size={17} /></span><span>Upcoming</span></div>
                      <strong>{upcomingTasks.length}</strong>
                      <small>Project tasks due in 7 days</small>
                    </article>
                  </section>

                  <section className="tf-panel tf-chart-panel">
                    <div className="tf-panel-heading">
                      <div><h2>Task activity</h2><p>Completed tasks by weekday, based on their last update</p></div>
                      <span className="tf-period-pill"><CalendarDays size={13} /> This week <ChevronDown size={13} /></span>
                    </div>
                    <div className="tf-chart-wrap">
                      <div className="tf-chart-y"><span>{maxWeeklyCount}</span><span>{Math.ceil(maxWeeklyCount / 2)}</span><span>0</span></div>
                      <div className="tf-chart">
                        <div className="tf-chart-gridlines"><i /><i /><i /></div>
                        {weeklyProgress.map((day, index) => (
                          <div className="tf-chart-day" key={day.label} title={`${day.count} task(s) last updated on ${day.date.toLocaleDateString()}`}>
                            <div className="tf-chart-track"><span className={index === Math.min(4, Math.max(0, new Date().getDay() - 1)) ? "current" : ""} style={{ height: `${day.count ? Math.max(9, (day.count / maxWeeklyCount) * 100) : 3}%` }} /></div>
                            <small>{day.label}</small>
                          </div>
                        ))}
                        <div className="tf-chart-callout"><span /> <strong>{completedThisWeek}</strong><span>completed this week</span></div>
                      </div>
                    </div>
                    <div className="tf-chart-footnote"><span><i className="tf-dot-blue" /> Completed tasks</span><small>Task API exposes last-updated time, not a separate completion timestamp.</small></div>
                  </section>

                  <section className="tf-panel tf-projects-panel">
                    <div className="tf-panel-heading tf-project-heading">
                      <div><h2>Your workspace</h2><p>Projects and people you work with</p></div>
                      <div className="tf-tabs" role="tablist" aria-label="Workspace view">
                        <button role="tab" aria-selected={projectTab === "projects"} className={projectTab === "projects" ? "active" : ""} onClick={() => setProjectTab("projects")}>Projects</button>
                        <button role="tab" aria-selected={projectTab === "members"} className={projectTab === "members" ? "active" : ""} onClick={() => setProjectTab("members")}>Members</button>
                      </div>
                    </div>
                    {projectTab === "projects" ? (
                      projects.length === 0 ? <div className="tf-empty-state"><span className="tf-empty-icon"><FolderKanban size={20} /></span><strong>Your first project starts here</strong><p>Create a project to bring tasks and teammates together.</p><button className="tf-primary-button tf-small-button" onClick={() => setShowCreateProject(true)}><Plus size={14} /> Create project</button></div> :
                      <div className="tf-project-list">{projects.slice(0, 4).map((project) => (
                        <article
                          className="tf-project-row tf-project-row-clickable"
                          key={project.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => openProject(project.id)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              openProject(project.id);
                            }
                          }}
                          aria-label={`Open project ${project.name}`}
                        >
                          <span className="tf-project-mark"><FolderKanban size={16} /></span>
                          <div className="tf-project-copy"><strong>{project.name}</strong><small>{project.description?.trim() || "No description added"}</small></div>
                          <div className="tf-project-avatars">{project.members.slice(0, 3).map((member) => <Avatar key={member.user.id} user={member.user} size="sm" />)}{project.members.length > 3 && <span className="tf-avatar tf-avatar-sm tf-avatar-extra">+{project.members.length - 3}</span>}</div>
                          <span className={`tf-status-pill ${project.status.toLowerCase()}`}>{statusLabel(project.status)}</span>
                          <small className="tf-project-date">{formatDate(project.updatedAt)}</small>
                        </article>
                      ))}</div>
                    ) : (
                      collaborators.length === 0 ? <div className="tf-empty-state"><span className="tf-empty-icon"><Users size={20} /></span><strong>Your team will show up here</strong><p>Invite teammates through a project to start collaborating.</p></div> :
                      <div className="tf-member-list">{collaborators.slice(0, 4).map((person) => <div className="tf-member-row" key={person.user.id}><Avatar user={person.user} /><span><strong>{person.user.name}</strong><small>{person.user.email}</small></span><small className="tf-member-project-count">{person.projectNames.size} {person.projectNames.size === 1 ? "project" : "projects"}</small></div>)}</div>
                    )}
                    {projects.length > 0 && <button className="tf-panel-link" onClick={() => openView(projectTab === "projects" ? "projects" : "members")}>View all {projectTab} <ArrowRight size={14} /></button>}
                  </section>

                  <section className="tf-panel tf-shared-tasks-panel">
                    <div className="tf-panel-heading">
                      <div><h2>Project tasks</h2><p>Work in progress across all your project teams</p></div>
                      <span className="tf-count-pill">{projectTasks.length} tasks</span>
                    </div>
                    {projectTasks.length === 0 ? (
                      <div className="tf-empty-inline"><ListTodo size={17} /><span>No project tasks yet. Tasks created by your team will appear here.</span></div>
                    ) : (
                      <div className="tf-shared-task-list">
                        {projectTasks.slice(0, 5).map((task) => (
                          <article className="tf-shared-task-row" key={task.id}>
                            <span className={`tf-priority-dot ${task.priority.toLowerCase()}`} />
                            <div className="tf-shared-task-copy">
                              <strong>{task.title}</strong>
                              <small>{task.project.name} · {task.assignedTo ? `Assigned to ${task.assignedTo.name}` : "Unassigned"}</small>
                            </div>
                            <span className={`tf-status-pill task-${task.status.toLowerCase()}`}>{statusLabel(task.status)}</span>
                            <small className="tf-shared-task-date">{task.dueDate ? formatDate(task.dueDate) : "No due date"}</small>
                          </article>
                        ))}
                      </div>
                    )}
                    {projectTasks.length > 0 && <button className="tf-panel-link" onClick={() => { setTaskScope("PROJECT"); setTaskProjectFilter("ALL"); openView("tasks"); }}>View all project tasks <ArrowRight size={14} /></button>}
                  </section>
                </div>

                <aside className="tf-overview-aside">
                  <section className="tf-panel tf-quick-panel">
                    <div className="tf-quick-intro"><div><span className="tf-eyebrow"><Sparkles size={12} /> GET MOVING</span><h2>Start your next step</h2><p>Pick up where your team left off.</p></div><span className="tf-quick-spark"><Sparkles size={20} /></span></div>
                    <div className="tf-quick-list">
                      {canCreateTask
                        ? <button onClick={() => openCreateTask()}><span className="tf-quick-icon blue"><ListTodo size={16} /></span><span><strong>Create a task</strong><small>Add work to an existing project</small></span><ChevronRight size={16} /></button>
                        : <div className="tf-quick-permission-note">Task creation is available to project owners and admins.</div>}
                      <button onClick={() => setShowCreateProject(true)}><span className="tf-quick-icon violet"><Plus size={16} /></span><span><strong>Create a project</strong><small>Set up a new team workspace</small></span><ChevronRight size={16} /></button>
                      <button onClick={() => openView("tasks")}><span className="tf-quick-icon amber"><ListTodo size={16} /></span><span><strong>Review my tasks</strong><small>{tasks.length} assigned to you</small></span><ChevronRight size={16} /></button>
                      <button onClick={() => openView("invitations")}><span className="tf-quick-icon amber"><Mail size={16} /></span><span><strong>Project invitations</strong><small>{invitations.length} waiting for a response</small></span><ChevronRight size={16} /></button>
                      <button onClick={() => openView("activity")}><span className="tf-quick-icon green"><Activity size={16} /></span><span><strong>See team activity</strong><small>Latest project updates</small></span><ChevronRight size={16} /></button>
                    </div>
                  </section>

                  <section className="tf-panel tf-breakdown-panel">
                    <div className="tf-panel-heading"><div><h2>Task breakdown</h2><p>Across all projects you belong to</p></div><button className="tf-panel-icon-button" onClick={() => openView("tasks")} aria-label="View tasks"><SlidersHorizontal size={15} /></button></div>
                    <div className="tf-breakdown-total"><strong>{summary.tasks.total}</strong><span>total tasks</span></div>
                    <div className="tf-breakdown-bars">{taskStatusRows.map((row) => <span key={row.key} className={row.key} style={{ width: `${summary.tasks.total ? (row.count / summary.tasks.total) * 100 : 0}%` }} />)}</div>
                    <div className="tf-breakdown-list">{taskStatusRows.map((row) => <div key={row.key}><span><i className={row.key} />{row.label}</span><strong>{row.count}</strong></div>)}</div>
                    {summary.tasks.overdue > 0 && <div className="tf-overdue-note"><Clock3 size={14} /> {summary.tasks.overdue} overdue {summary.tasks.overdue === 1 ? "task needs" : "tasks need"} attention</div>}
                  </section>

                  <section className="tf-panel tf-my-tasks-panel">
                    <div className="tf-panel-heading">
                      <div><h2>My tasks</h2><p>Tasks assigned directly to you</p></div>
                      <span className="tf-count-pill">{tasks.length}</span>
                    </div>
                    {tasks.length === 0 ? (
                      <div className="tf-empty-inline"><CheckCircle2 size={17} /><span>Nothing assigned to you yet. You can still follow your team's project tasks.</span></div>
                    ) : (
                      <div className="tf-my-task-preview-list">
                        {tasks.slice(0, 4).map((task) => (
                          <article className="tf-my-task-preview-row" key={task.id}>
                            <span className={`tf-priority-dot ${task.priority.toLowerCase()}`} />
                            <div className="tf-my-task-preview-copy">
                              <strong>{task.title}</strong>
                              <small>{task.project.name}</small>
                            </div>
                            <span className={`tf-status-pill task-${task.status.toLowerCase()}`}>{statusLabel(task.status)}</span>
                            <TaskWorkflowActions taskId={task.id} task={task} busy={workflowActionTaskId === task.id} onAction={handleTaskWorkflowAction} onReview={openTaskReview} />
                          </article>
                        ))}
                      </div>
                    )}
                    <button className="tf-panel-link" onClick={() => { setTaskScope("MINE"); setTaskFilter("ALL"); openView("tasks"); }}>Open my tasks <ArrowRight size={14} /></button>
                  </section>

                  <section className="tf-panel tf-inbox-panel">
                    <div className="tf-panel-heading"><div><h2>Your inbox</h2><p>Messages and invitations</p></div><Inbox size={17} /></div>
                    <button className="tf-inbox-row" onClick={() => openView("notifications")}><span className="tf-inbox-icon"><Bell size={15} /></span><span><strong>Notifications</strong><small>{unreadNotifications} unread</small></span><ChevronRight size={15} /></button>
                    <button className="tf-inbox-row" onClick={() => openView("invitations")}><span className="tf-inbox-icon"><Mail size={15} /></span><span><strong>Invitations</strong><small>{invitations.length} pending</small></span><ChevronRight size={15} /></button>
                  </section>
                </aside>
              </div>
            )}

            {view === "projects" && (
              <Projects
                projects={projects}
                currentUserId={user?.id || ""}
                onCreateProject={() => setShowCreateProject(true)}
                onSelectProject={openProject}
                onUpdateProject={handleUpdateProject}
                onDeleteProject={handleDeleteProject}
              />
            )}

            {view === "project" && (
              selectedProject ? (
                <ProjectDetailsPage
                  key={selectedProject.id}
                  project={selectedProject}
                  tasks={selectedProjectTasks}
                  currentUserId={user?.id || ""}
                  canCreateTask={Boolean(canCreateTaskInSelectedProject)}
                  features={projectFeaturesForSelectedProject}
                  canManageFeatures={selectedProjectMembership?.role === "OWNER" || selectedProjectMembership?.role === "ADMIN"}
                  teams={projectTeamsForSelectedProject}
                  teamsLoading={projectTeamsLoading}
                  teamsError={projectTeamsErrorForSelectedProject}
                  canManageTeams={selectedProjectMembership?.role === "OWNER"}
                  onRefreshTeams={async () => {
                    setProjectTeamsRefreshing(true);
                    setProjectTeamsError("");
                    try {
                      const items = await apiRequest<ProjectTeam[]>(`/team/projects/${selectedProject.id}`, { cache: "reload" });
                      setProjectTeams(items);
                      setProjectTeamsProjectId(selectedProject.id);
                    } catch (error) {
                      setProjectTeamsError(error instanceof Error ? error.message : "Could not load project teams.");
                      setProjectTeamsProjectId(selectedProject.id);
                    } finally {
                      setProjectTeamsRefreshing(false);
                    }
                  }}
                  activities={activities}
                  journeyEvents={projectJourneyForSelectedProject}
                  onTaskWorkflowAction={handleTaskWorkflowAction}
                  onReviewTask={openTaskReview}
                  workflowActionTaskId={workflowActionTaskId}
                  unreadNotifications={unreadNotifications}
                  pendingInvitations={invitations.length}
                  onBackToProjects={() => openView("projects")}
                  onCreateTask={() => openCreateTask(selectedProject.id)}
                  onOpenActivity={() => openView("activity")}
                  onOpenNotifications={() => openView("notifications")}
                  onOpenInvitations={() => openView("invitations")}
                  onInviteMember={() => openProjectInviteDialog(undefined, "")}
                  onCreateTeam={async (payload) => {
                    await apiRequest(`/team/projects/${selectedProject.id}`, {
                      method: "POST",
                      body: JSON.stringify(payload),
                    });
                    const items = await apiRequest<ProjectTeam[]>(`/team/projects/${selectedProject.id}`);
                    setProjectTeams(items);
                    setProjectTeamsProjectId(selectedProject.id);
                    setPageNotice("Project team created successfully.");
                  }}
                  onUpdateTeam={async (teamId, payload) => {
                    await apiRequest(`/team/projects/${selectedProject.id}/${teamId}`, {
                      method: "PATCH",
                      body: JSON.stringify(payload),
                    });
                    const items = await apiRequest<ProjectTeam[]>(`/team/projects/${selectedProject.id}`);
                    setProjectTeams(items);
                    setProjectTeamsProjectId(selectedProject.id);
                    setPageNotice("Project team updated successfully.");
                  }}
                  onDeleteTeam={async (teamId) => {
                    await apiRequest(`/team/projects/${selectedProject.id}/${teamId}`, {
                      method: "DELETE",
                    });
                    setProjectTeams((current) => current.filter((team) => team.id !== teamId));
                    setProjectTeamsProjectId(selectedProject.id);
                    setPageNotice("Project team deleted successfully.");
                  }}
                  onAddTeamMember={async (teamId, memberUserId) => {
                    await apiRequest(`/team/projects/${selectedProject.id}/${teamId}/members`, {
                      method: "POST",
                      body: JSON.stringify({ memberUserId }),
                    });
                    const items = await apiRequest<ProjectTeam[]>(`/team/projects/${selectedProject.id}`);
                    setProjectTeams(items);
                    setProjectTeamsProjectId(selectedProject.id);
                    setPageNotice("Member added to the team.");
                  }}
                  onRemoveTeamMember={async (teamId, memberUserId) => {
                    await apiRequest(`/team/projects/${selectedProject.id}/${teamId}/members/${memberUserId}`, {
                      method: "DELETE",
                    });
                    const items = await apiRequest<ProjectTeam[]>(`/team/projects/${selectedProject.id}`);
                    setProjectTeams(items);
                    setProjectTeamsProjectId(selectedProject.id);
                    setPageNotice("Member removed from the team.");
                  }}
                  onCreateFeature={async (payload) => {
                    await apiRequest(`/feature/projects/${selectedProject.id}`, {
                      method: "POST",
                      body: JSON.stringify(payload),
                    });
                    const items = await apiRequest<ProjectFeature[]>(`/feature/projects/${selectedProject.id}`);
                    setProjectFeatures(items);
                    setProjectFeaturesProjectId(selectedProject.id);
                    setPageNotice("Feature created successfully.");
                  }}
                  onUpdateFeature={async (featureId, payload) => {
                    await apiRequest(`/feature/projects/${selectedProject.id}/${featureId}`, {
                      method: "PATCH",
                      body: JSON.stringify(payload),
                    });
                    const items = await apiRequest<ProjectFeature[]>(`/feature/projects/${selectedProject.id}`);
                    setProjectFeatures(items);
                    setProjectFeaturesProjectId(selectedProject.id);
                    setPageNotice("Feature updated successfully.");
                  }}
                  onDeleteFeature={async (featureId) => {
                    await apiRequest(`/feature/projects/${selectedProject.id}/${featureId}`, {
                      method: "DELETE",
                    });
                    setProjectTasks((current) => current.map((task) => task.featureId === featureId
                      ? { ...task, featureId: null, feature: null }
                      : task));
                    const items = await apiRequest<ProjectFeature[]>(`/feature/projects/${selectedProject.id}`);
                    setProjectFeatures(items);
                    setProjectFeaturesProjectId(selectedProject.id);
                    setPageNotice("Feature deleted. Its tasks are still in the project.");
                  }}
                  onReorderFeatures={async (orderedIds) => {
                    const items = await apiRequest<ProjectFeature[]>(`/feature/projects/${selectedProject.id}/reorder`, {
                      method: "PATCH",
                      body: JSON.stringify({ orderedIds }),
                    });
                    setProjectFeatures(items);
                    setProjectFeaturesProjectId(selectedProject.id);
                  }}
                  onAssignTaskFeature={async (taskId, featureId) => {
                    const updated = await apiRequest<Pick<ProjectTask, "featureId" | "feature">>(`/tasks/${taskId}`, {
                      method: "PATCH",
                      body: JSON.stringify({ featureId }),
                    });
                    setProjectTasks((current) => current.map((task) => task.id === taskId
                      ? { ...task, featureId: updated.featureId, feature: updated.feature }
                      : task));
                    const items = await apiRequest<ProjectFeature[]>(`/feature/projects/${selectedProject.id}`);
                    setProjectFeatures(items);
                    setProjectFeaturesProjectId(selectedProject.id);
                  }}
                  onAssignTaskTeam={async (taskId, teamId) => {
                    const updated = await apiRequest<Pick<ProjectTask, "teamId" | "team">>(`/tasks/${taskId}`, {
                      method: "PATCH",
                      body: JSON.stringify({ teamId }),
                    });
                    setProjectTasks((current) => current.map((task) => task.id === taskId
                      ? { ...task, teamId: updated.teamId, team: updated.team }
                      : task));
                  }}
                  onCreateTeamTask={(teamId) => openCreateTask(selectedProject.id, teamId)}
                  onOpenTaskDiscussion={(task) => setDiscussionTask({
                    id: task.id,
                    title: task.title,
                    projectName: task.project.name,
                  })}
                />
              ) : (
                <section className="tf-panel tf-full-panel tf-project-not-found">
                  <strong>Project not found</strong>
                  <p>This project may have been deleted or you may no longer be a member.</p>
                  <button className="tf-secondary-button tf-small-button" onClick={() => openView("projects")}>Back to all projects</button>
                </section>
              )
            )}

            {view === "tasks" && (
              <section className="tf-panel tf-full-panel">
                <div className="tf-panel-heading">
                  <div><h2>{taskScope === "PROJECT" ? "Project tasks" : "My tasks"}</h2><p>{taskScope === "PROJECT" ? "All tasks in projects you belong to, including work assigned to teammates." : "Only tasks assigned directly to your account."}</p></div>
                  <span className="tf-count-pill">{taskScope === "PROJECT" ? projectTasks.length : tasks.length} tasks</span>
                </div>

                <div className="tf-task-scope-tabs" role="tablist" aria-label="Task scope">
                  <button role="tab" aria-selected={taskScope === "PROJECT"} className={taskScope === "PROJECT" ? "active" : ""} onClick={() => { setTaskScope("PROJECT"); setTaskProjectFilter("ALL"); setTaskFilter("ALL"); }}>
                    <Users size={14} /> Project tasks <span>{projectTasks.length}</span>
                  </button>
                  <button role="tab" aria-selected={taskScope === "MINE"} className={taskScope === "MINE" ? "active" : ""} onClick={() => { setTaskScope("MINE"); setTaskFilter("ALL"); }}>
                    <CheckCircle2 size={14} /> Assigned to me <span>{tasks.length}</span>
                  </button>
                </div>

                <div className="tf-filter-row">
                  <span><SlidersHorizontal size={14} /> Filter</span>
                  {taskScope === "PROJECT" && (
                    <label className="tf-project-task-filter">
                      <span>Project</span>
                      <select value={taskProjectFilter} onChange={(event) => setTaskProjectFilter(event.target.value)}>
                        <option value="ALL">All projects</option>
                        {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
                      </select>
                    </label>
                  )}
                  {(["ALL", "TODO", "IN_PROGRESS", "IN_REVIEW", "COMPLETED"] as TaskFilter[]).map((filter) => (
                    <button key={filter} className={taskFilter === filter ? "active" : ""} onClick={() => setTaskFilter(filter)}>
                      {filter === "ALL" ? "All statuses" : statusLabel(filter)}
                    </button>
                  ))}
                </div>

                {taskScope === "PROJECT" ? (
                  filteredProjectTasks.length === 0 ? (
                    <div className="tf-empty-state"><span className="tf-empty-icon"><ListTodo size={20} /></span><strong>No project tasks in this view</strong><p>Tasks created in your projects will appear here for the whole team to follow.</p></div>
                  ) : (
                    <div className="tf-task-list">
                      {filteredProjectTasks.map((task) => (
                        <article className="tf-task-row" key={task.id}>
                          <span className={`tf-priority-dot ${task.priority.toLowerCase()}`} />
                          <div className="tf-task-copy">
                            <strong>{task.title}</strong>
                            <small>{task.project.name} · {task.assignedTo ? `Assigned to ${task.assignedTo.name}` : "Unassigned"} · Created by {task.createdBy.name}</small>
                          </div>
                          <span className={`tf-status-pill task-${task.status.toLowerCase()}`}>{statusLabel(task.status)}</span>
                          <span className={`tf-priority-label ${task.priority.toLowerCase()}`}>{priorityLabel(task.priority)}</span>
                          <span className="tf-task-due">{task.dueDate ? <><CalendarDays size={13} /> {formatDate(task.dueDate)}</> : "No due date"}</span>
                          <button
                            type="button"
                            className="tf-task-discuss-button"
                            onClick={() => setDiscussionTask({ id: task.id, title: task.title, projectName: task.project.name })}
                            aria-label={`Open discussion for ${task.title}`}
                          >
                            <MessageSquare size={13} /> Discuss
                          </button>
                          <TaskWorkflowActions taskId={task.id} task={task} busy={workflowActionTaskId === task.id} onAction={handleTaskWorkflowAction} onReview={openTaskReview} />
                        </article>
                      ))}
                    </div>
                  )
                ) : (
                  filteredMyTasks.length === 0 ? (
                    <div className="tf-empty-state"><span className="tf-empty-icon"><CheckCircle2 size={20} /></span><strong>No tasks assigned to you in this view</strong><p>Tasks assigned to your account will appear here. You can still see all team work under Project tasks.</p></div>
                  ) : (
                    <div className="tf-task-list">
                      {filteredMyTasks.map((task) => (
                        <article className="tf-task-row" key={task.id}>
                          <span className={`tf-priority-dot ${task.priority.toLowerCase()}`} />
                          <div className="tf-task-copy"><strong>{task.title}</strong><small>{task.project.name}</small></div>
                          <span className={`tf-status-pill task-${task.status.toLowerCase()}`}>{statusLabel(task.status)}</span>
                          <span className={`tf-priority-label ${task.priority.toLowerCase()}`}>{priorityLabel(task.priority)}</span>
                          <span className="tf-task-due">{task.dueDate ? <><CalendarDays size={13} /> {formatDate(task.dueDate)}</> : "No due date"}</span>
                          <button
                            type="button"
                            className="tf-task-discuss-button"
                            onClick={() => setDiscussionTask({ id: task.id, title: task.title, projectName: task.project.name })}
                            aria-label={`Open discussion for ${task.title}`}
                          >
                            <MessageSquare size={13} /> Discuss
                          </button>
                          <TaskWorkflowActions taskId={task.id} task={task} busy={workflowActionTaskId === task.id} onAction={handleTaskWorkflowAction} onReview={openTaskReview} />
                        </article>
                      ))}
                    </div>
                  )
                )}
              </section>
            )}

            {view === "activity" && (
              <section className="tf-panel tf-full-panel">
                <div className="tf-panel-heading"><div><h2>Recent activity</h2><p>Latest 10 updates returned by your dashboard activity endpoint</p></div><span className="tf-count-pill">{activities.length} updates</span></div>
                {activities.length === 0 ? <div className="tf-empty-state"><span className="tf-empty-icon"><Activity size={20} /></span><strong>No activity yet</strong><p>Updates from your projects will appear here.</p></div> : <div className="tf-activity-list">{activities.map((item) => <article className="tf-activity-row" key={item.id}><Avatar user={item.actor || { name: "TaskFlow member", avatarUrl: null }} /><div className="tf-activity-copy"><strong>{item.actor?.name || "A team member"} <span>{readableAction(item.action)}</span></strong><small>in <b>{item.project.name}</b></small></div><time>{timeAgo(item.createdAt)}</time></article>)}</div>}
              </section>
            )}

            {view === "members" && (
              <section className="tf-panel tf-full-panel">
                <div className="tf-panel-heading"><div><h2>People in your workspace</h2><p>Unique teammates across your projects</p></div><span className="tf-count-pill">{collaborators.length} people</span></div>
                {collaborators.length === 0 ? <div className="tf-empty-state"><span className="tf-empty-icon"><Users size={20} /></span><strong>No collaborators yet</strong><p>People become visible here when they join one of your projects.</p></div> : <div className="tf-member-grid">{collaborators.map((person) => <article className="tf-member-card" key={person.user.id}><Avatar user={person.user} size="lg" /><div><strong>{person.user.name}</strong><small>{person.user.email}</small></div><span>{person.projectNames.size} {person.projectNames.size === 1 ? "project" : "projects"}</span></article>)}</div>}
              </section>
            )}

            {view === "notifications" && (
              <section className="tf-panel tf-full-panel">
                <div className="tf-panel-heading"><div><h2>Notifications</h2><p>Your latest updates from TaskFlow</p></div>{unreadNotifications > 0 && <button className="tf-secondary-button tf-small-button" onClick={() => void handleMarkAllRead()}>Mark all read</button>}</div>
                {notifications.length === 0 ? <div className="tf-empty-state"><span className="tf-empty-icon"><Bell size={20} /></span><strong>You’re all caught up</strong><p>New notifications will appear here.</p></div> : <div className="tf-notification-list">{notifications.map((notification) => <article className={`tf-notification-row ${notification.readAt ? "is-read" : "is-unread"}`} key={notification.id}><span className="tf-notification-indicator" /><div><strong>{notification.title}</strong><p>{notification.message}</p><small>{timeAgo(notification.createdAt)}</small>{notification.relatedTask && <small className="tf-notification-context">{notification.relatedTask.title}{notification.relatedProject ? " · " + notification.relatedProject.name : ""}</small>}</div>{!notification.readAt && <button className="tf-mark-read" onClick={() => void handleMarkRead(notification.id)}>Mark read</button>}</article>)}</div>}
              </section>
            )}

            {view === "invitations" && (
              <section className="tf-panel tf-full-panel">
                <div className="tf-panel-heading"><div><h2>Project invitations</h2><p>Invitations addressed to your account</p></div><span className="tf-count-pill">{invitations.length} pending</span></div>
                {invitations.length === 0 ? <div className="tf-empty-state"><span className="tf-empty-icon"><Mail size={20} /></span><strong>No pending invitations</strong><p>You’ll see new project invitations here.</p></div> : <div className="tf-invitation-list">{invitations.map((invitation) => <article className="tf-invitation-row" key={invitation.id}><span className="tf-project-mark"><FolderKanban size={16} /></span><div className="tf-invitation-copy"><strong>{invitation.title}</strong><p>{invitation.message?.trim() || `${invitation.invitedBy.name} invited you to join ${invitation.project.name}.`}</p><small>{invitation.project.name} · Invited by {invitation.invitedBy.name} · Role: <b>{invitation.role.toLowerCase()}</b> ({invitation.role === "ADMIN" ? "administrative access" : "project collaboration access"}) · Expires {formatDate(invitation.expiresAt)}</small></div><div className="tf-invitation-actions"><button className="tf-secondary-button tf-small-button" onClick={() => void handleInvitation(invitation.id, "decline")} disabled={invitationActionId === invitation.id}>Decline</button><button className="tf-primary-button tf-small-button" onClick={() => void handleInvitation(invitation.id, "accept")} disabled={invitationActionId === invitation.id}>{invitationActionId === invitation.id ? "Saving…" : "Accept"}</button></div></article>)}</div>}
              </section>
            )}

            {view === "profile" && user && (
              <ProfilePage
                user={user}
                projectCount={projects.length}
                activeProjectCount={activeProjects.length}
                completedTaskCount={summary.tasks.completed}
                onSaveProfile={handleSaveProfile}
              />
            )}

            {view === "settings" && (
              <SettingsPage
                preferences={preferences}
                onPreferenceChange={handlePreferenceChange}
                onChangePassword={handleChangePassword}
              />
            )}

            <footer className="tf-footer"><span>© {new Date().getFullYear()} TaskFlow</span><span>Make teamwork feel effortless.</span><button onClick={() => void handleLogout()} disabled={loggingOut}><LogOut size={14} /> {loggingOut ? "Signing out…" : "Sign out"}</button></footer>
          </div>
        </div>
      </div>


      {showCreateTask && (
        <div className="tf-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeCreateTask(); }}>
          <form className="tf-create-modal tf-task-modal" onSubmit={handleCreateTask}>
            <div className="tf-modal-header">
              <div>
                <span className="tf-modal-icon"><ListTodo size={17} /></span>
                <div><h2>Create a task</h2><p>Add a clear next step to one of your project workspaces.</p></div>
              </div>
              <button type="button" className="tf-modal-close" aria-label="Close" onClick={closeCreateTask}><X size={18} /></button>
            </div>

            {taskCreationProjects.length === 0 ? (
              <div className="tf-task-no-project">
                <span className="tf-empty-icon"><FolderKanban size={20} /></span>
                <strong>No project where you can create tasks</strong>
                <p>Join a project team to create team work, or use a project where you are an Owner or Admin.</p>
              </div>
            ) : (
              <>
                <div className="tf-task-fields-grid">
                  <div className="tf-task-field tf-task-field-wide">
                    <label htmlFor="task-project">Project <span>Required</span></label>
                    <select
                      id="task-project"
                      value={taskProjectId}
                      onChange={(event) => {
                        setTaskProjectId(event.target.value);
                        setTaskAssigneeId(user?.id || "");
                        setTaskFeatureId("");
                        setTaskTeamId("");
                      }}
                      required
                    >
                      <option value="">Select an existing project</option>
                      {taskCreationProjects.map((project) => (
                        <option key={project.id} value={project.id}>{project.name}</option>
                      ))}
                    </select>
                    <small className="tf-task-field-hint">Choose where this task belongs. Completed and archived projects are not available.</small>
                  </div>

                  <div className="tf-task-field">
                    <label htmlFor="task-title">Task title <span>Required</span></label>
                    <input
                      id="task-title"
                      value={taskTitle}
                      onChange={(event) => setTaskTitle(event.target.value)}
                      placeholder="e.g. Design the onboarding flow"
                      maxLength={160}
                      autoFocus
                      required
                    />
                    <small className="tf-task-field-hint">{taskTitle.trim().length}/160 characters</small>
                  </div>

                  <div className="tf-task-field">
                    <label htmlFor="task-priority">Priority</label>
                    <select id="task-priority" value={taskPriority} onChange={(event) => setTaskPriority(event.target.value as Task["priority"])}>
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                      <option value="URGENT">Urgent</option>
                    </select>
                    <small className="tf-task-field-hint">Set the urgency for your team.</small>
                  </div>

                  <div className="tf-task-field">
                    <label htmlFor="task-assignee">Assign to</label>
                    <select id="task-assignee" value={taskAssigneeId} onChange={(event) => setTaskAssigneeId(event.target.value)}>
                      <option value="">Unassigned</option>
                      {taskAssigneeOptions.map((member) => (
                        <option key={member.user.id} value={member.user.id}>
                          {member.user.name}{member.user.id === user?.id ? " (you)" : ""} · {member.role.toLowerCase()}
                        </option>
                      ))}
                    </select>
                    <small className="tf-task-field-hint">{selectedTaskTeam ? "Only members of the selected team can be assigned." : "Choose a team to limit assignments to its roster."}</small>
                  </div>

                  <div className="tf-task-field">
                    <label htmlFor="task-feature">Feature <span>Required</span></label>
                    <select
                      id="task-feature"
                      value={taskFeatureId}
                      onChange={(event) => {
                        const nextFeatureId = event.target.value;
                        setTaskFeatureId(nextFeatureId);
                        const nextFeature = taskFeaturesForSelectedProject.find((feature) => feature.id === nextFeatureId);
                        if (nextFeature?.teamId && (canManageTaskProject || availableTaskTeams.some((team) => team.id === nextFeature.teamId))) {
                          setTaskTeamId(nextFeature.teamId);
                          const owningTeam = availableTaskTeams.find((team) => team.id === nextFeature.teamId);
                          if (taskAssigneeId && owningTeam && !owningTeam.members.some((member) => member.userId === taskAssigneeId)) {
                            setTaskAssigneeId("");
                          }
                        } else if (!canManageTaskProject && !taskTeamId) {
                          setTaskTeamId(availableTaskTeams[0]?.id || "");
                        }
                      }}
                      required
                    >
                      <option value="">Select a Feature</option>
                      {taskFeaturesForSelectedProject.map((feature) => (
                        <option key={feature.id} value={feature.id}>
                          {feature.name}{feature.team?.name ? ` · ${feature.team.name}` : ""}
                        </option>
                      ))}
                    </select>
                    <small className="tf-task-field-hint">Every new task belongs to a meaningful project deliverable.</small>
                  </div>

                  <div className="tf-task-field">
                    <label htmlFor="task-team">Working team <span>{canManageTaskProject ? "Optional" : "Required"}</span></label>
                    <select
                      id="task-team"
                      value={taskTeamId}
                      onChange={(event) => {
                        const nextTeamId = event.target.value;
                        setTaskTeamId(nextTeamId);
                        if (nextTeamId !== "__none__") {
                          const nextTeam = availableTaskTeams.find((team) => team.id === nextTeamId);
                          if (taskAssigneeId && nextTeam && !nextTeam.members.some((member) => member.userId === taskAssigneeId)) {
                            setTaskAssigneeId("");
                          }
                        }
                      }}
                      required={!canManageTaskProject}
                    >
                      <option value="">Select a team</option>
                      {canManageTaskProject && <option value="__none__">Project-wide (no team)</option>}
                      {availableTaskTeams.map((team) => (
                        <option key={team.id} value={team.id}>{team.name}</option>
                      ))}
                    </select>
                    <small className="tf-task-field-hint">
                      {canManageTaskProject ? "Choose the team responsible for this task, or leave it at project level." : "Create tasks for a team you belong to."}
                    </small>
                  </div>

                  <div className="tf-task-field">
                    <label htmlFor="task-due-date">Due date <span>Optional</span></label>
                    <input id="task-due-date" type="date" value={taskDueDate} onChange={(event) => setTaskDueDate(event.target.value)} />
                    <small className="tf-task-field-hint">You can leave this blank.</small>
                  </div>

                  <div className="tf-task-field tf-task-field-wide">
                    <label htmlFor="task-description">Description <span>Optional</span></label>
                    <textarea id="task-description" value={taskDescription} onChange={(event) => setTaskDescription(event.target.value)} placeholder="Add context, acceptance criteria or useful notes…" rows={3} />
                  </div>
                </div>
                <p className="tf-task-start-status"><CheckCircle2 size={14} /> New tasks start with <strong>To do</strong> and belong to a Feature. The selected team determines who can manage the work and who can be assigned.</p>
              </>
            )}

            {taskFormError && <p className="tf-form-error"><AlertCircle size={14} /> {taskFormError}</p>}
            <div className="tf-modal-actions">
              <button type="button" className="tf-secondary-button" onClick={closeCreateTask} disabled={creatingTask}>Cancel</button>
              {taskCreationProjects.length > 0 && <button type="submit" className="tf-primary-button" disabled={creatingTask || !taskProjectId || !taskFeatureId || (!canManageTaskProject && !taskTeamId)}>{creatingTask ? "Creating…" : <><Plus size={15} /> Create task</>}</button>}
            </div>
          </form>
        </div>
      )}

      {showCreateProject && (
        <div className="tf-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeCreateModal(); }}>
          <form className="tf-create-modal" onSubmit={handleCreateProject}>
            <div className="tf-modal-header"><div><span className="tf-modal-icon"><Plus size={17} /></span><div><h2>Create a project</h2><p>Give your team a place to organize work.</p></div></div><button type="button" className="tf-modal-close" aria-label="Close" onClick={closeCreateModal}><X size={18} /></button></div>
            <label htmlFor="project-name">Project name</label>
            <input id="project-name" value={projectName} onChange={(event) => setProjectName(event.target.value)} placeholder="e.g. Website redesign" maxLength={120} autoFocus />
            <label htmlFor="project-description">Description <span>Optional</span></label>
            <textarea id="project-description" value={projectDescription} onChange={(event) => setProjectDescription(event.target.value)} placeholder="What is this project about?" rows={3} />
            {projectFormError && <p className="tf-form-error"><AlertCircle size={14} /> {projectFormError}</p>}
            <div className="tf-modal-actions"><button type="button" className="tf-secondary-button" onClick={closeCreateModal} disabled={creatingProject}>Cancel</button><button type="submit" className="tf-primary-button" disabled={creatingProject}>{creatingProject ? "Creating…" : <><Plus size={15} /> Create project</>}</button></div>
          </form>
        </div>
      )}

      {reviewTask && (
        <TaskReviewDialog
          taskTitle={reviewTask.title}
          projectName={reviewTask.projectName}
          saving={workflowActionTaskId === reviewTask.id}
          error={reviewDialogError}
          onClose={() => { if (workflowActionTaskId !== reviewTask.id) { setReviewTask(null); setReviewDialogError(""); } }}
          onApprove={() => void handleTaskWorkflowAction(reviewTask.id, "APPROVE")}
          onRequestChanges={(feedback) => void handleTaskWorkflowAction(reviewTask.id, "REQUEST_CHANGES", feedback)}
        />
      )}

      {discussionTask && user && (
        <TaskCommentsDialog
          taskId={discussionTask.id}
          taskTitle={discussionTask.title}
          projectName={discussionTask.projectName}
          currentUserId={user.id}
          currentUser={user}
          onClose={() => setDiscussionTask(null)}
        />
      )}

      {inviteDialog && (
        <InviteMemberDialog
          key={`${inviteDialog.project.id}-${inviteDialog.selectedUser?.id ?? inviteDialog.initialQuery ?? "search"}`}
          project={inviteDialog.project}
          currentUserRole={
            inviteDialog.project.members.find((member) => member.user.id === user?.id)?.role === "ADMIN"
              ? "ADMIN"
              : "OWNER"
          }
          initialQuery={inviteDialog.initialQuery}
          initialUser={inviteDialog.selectedUser}
          onSearch={searchWorkspaceUsers}
          onSubmit={handleSendProjectInvitation}
          onClose={() => setInviteDialog(null)}
        />
      )}
    </main>
  );
}
