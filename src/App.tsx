import { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu, Plus, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { api } from './api.ts';
import { AuditLogsView } from './components/AuditLogsView.tsx';
import { AuthGate, ChangePasswordModal } from './components/AuthGate.tsx';
import { DailyTasksView } from './components/DailyTasksView.tsx';
import { EmailSetupView } from './components/EmailSetupView.tsx';
import { MasterSetupView } from './components/MasterSetupView.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { ProjectModal } from './components/ProjectModal.tsx';
import { ProjectsView } from './components/ProjectsView.tsx';
import { ReassignTaskModal } from './components/ReassignTaskModal.tsx';
import { ReportsHostView } from './components/ReportsHostView.tsx';
import { type NavTab, Sidebar } from './components/Sidebar.tsx';
import { todayLocalDate } from './components/StatusText.tsx';
import { TaskModal } from './components/TaskModal.tsx';
import { TeamSitesView } from './components/TeamSitesView.tsx';
import { UserAccessConsoleView } from './components/UserAccessConsoleView.tsx';
import { hasPermission } from './permissions.ts';
import type {
  BootstrapPayload,
  DailyTask,
  ItProject,
  OpsConfigOptions,
  ProjectHealth,
  Site,
  SiteProcess,
  TeamMember,
} from './types.ts';

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'Command Overview',
  daily: 'Daily Task Updates',
  projects: 'IT Projects & Ramps',
  team: 'Sites, Processes & Team Roster',
  audit: 'Audit & Accountability Trail',
  setup: 'Master Setup & Options',
  users: 'User Access Console',
  email: 'Email & Auto-Digest',
  reports: 'Reports & Local Host Link',
};

export default function App() {
  const [authStatus, setAuthStatus] = useState<{
    checked: boolean;
    needsSetup: boolean;
    isAuthenticated: boolean;
    organizationName: string;
  }>({
    checked: false,
    needsSetup: false,
    isAuthenticated: false,
    organizationName: 'BPO Enterprise IT Operations',
  });

  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedSiteId, setSelectedSiteId] = useState<string>('ALL');
  const [darkMode, setDarkMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Modals & Drawers
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [editingTask, setEditingTask] = useState<DailyTask | null>(null);
  const [taskPrefill, setTaskPrefill] = useState<Partial<DailyTask> | null>(null);
  const [inspectedTask, setInspectedTask] = useState<DailyTask | null>(null);
  const [reassignTargetTask, setReassignTargetTask] = useState<DailyTask | null>(null);

  const [showProjectModal, setShowProjectModal] = useState(false);
  const [editingProject, setEditingProject] = useState<ItProject | null>(null);
  const [inspectedProject, setInspectedProject] = useState<ItProject | null>(null);

  const [showChangePassword, setShowChangePassword] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  const notify = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ text, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4200);
  }, []);

  const refreshBootstrap = useCallback(async () => {
    try {
      setLoadError('');
      const payload = await api.bootstrap();
      setData(payload);
      setInspectedTask((prev) =>
        prev ? payload.tasks.find((t) => t.id === prev.id) || null : null
      );
      setInspectedProject((prev) =>
        prev ? payload.projects.find((p) => p.id === prev.id) || null : null
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach OpsLedger IT server.');
    }
  }, []);

  const checkAuthAndLoad = useCallback(async () => {
    setLoading(true);
    try {
      setLoadError('');
      const status = await api.authStatus();
      setAuthStatus({
        checked: true,
        needsSetup: status.needsSetup,
        isAuthenticated: status.isAuthenticated,
        organizationName: status.organizationName,
      });
      if (status.isAuthenticated) {
        await refreshBootstrap();
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach OpsLedger IT server.');
    } finally {
      setLoading(false);
    }
  }, [refreshBootstrap]);

  useEffect(() => {
    checkAuthAndLoad();
  }, [checkAuthAndLoad]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const currentUser = data?.auth.currentUser || null;
  const canReadTasks = hasPermission(currentUser, 'tasks', 'read');
  const canWriteTasks = hasPermission(currentUser, 'tasks', 'write');
  const canManageTasks = hasPermission(currentUser, 'tasks', 'manage');

  const canReadProjects = hasPermission(currentUser, 'projects', 'read');
  const canWriteProjects = hasPermission(currentUser, 'projects', 'write');
  const canManageProjects = hasPermission(currentUser, 'projects', 'manage');

  const canReadSites = hasPermission(currentUser, 'sites', 'read');
  const canWriteSites = hasPermission(currentUser, 'sites', 'write');
  const canManageSites = hasPermission(currentUser, 'sites', 'manage');

  const canReadProcesses = hasPermission(currentUser, 'processes', 'read');
  const canWriteProcesses = hasPermission(currentUser, 'processes', 'write');
  const canManageProcessesPerm = hasPermission(currentUser, 'processes', 'manage');

  const canReadRoster = hasPermission(currentUser, 'roster', 'read');
  const canWriteRoster = hasPermission(currentUser, 'roster', 'write');
  const canManageRosterPerm = hasPermission(currentUser, 'roster', 'manage');

  const canReadUsers = hasPermission(currentUser, 'users', 'read');
  const canReadEmail = hasPermission(currentUser, 'email', 'read');
  const canReadSetup = hasPermission(currentUser, 'settings', 'read');
  const canReadReports = hasPermission(currentUser, 'reports', 'read');
  const canExportReports = hasPermission(currentUser, 'reports', 'write');

  const canManageAdmin = Boolean(
    currentUser && (currentUser.role === 'Senior Manager IT' || currentUser.role === 'DM')
  );
  const canManageProcesses = canWriteProcesses;
  const canReassignAndManageRoster = canWriteTasks;

  useEffect(() => {
    if (!currentUser) return;
    const tabAllowed: Record<NavTab, boolean> = {
      overview: true,
      daily: canReadTasks,
      projects: canReadProjects,
      team: canReadSites || canReadProcesses || canReadRoster,
      audit: canReadReports,
      setup: canReadSetup,
      users: canReadUsers,
      email: canReadEmail,
      reports: canReadReports,
    };
    if (!tabAllowed[activeTab]) {
      setActiveTab('overview');
    }
  }, [
    currentUser,
    activeTab,
    canReadTasks,
    canReadProjects,
    canReadSites,
    canReadProcesses,
    canReadRoster,
    canReadReports,
    canReadSetup,
    canReadUsers,
    canReadEmail,
  ]);

  const activeMemberId = useMemo(() => {
    if (!data || !currentUser) return '';
    if (currentUser.linkedMemberId) return currentUser.linkedMemberId;
    return data.team.find((m) => m.active)?.id || '';
  }, [data, currentUser]);

  const today = todayLocalDate();
  const todayCount = useMemo(
    () => (data ? data.tasks.filter((t) => t.date === today).length : 0),
    [data, today]
  );
  const blockedCount = useMemo(() => {
    if (!data) return 0;
    const memberMap = new Map(data.team.map((m) => [m.id, m]));
    return data.tasks.filter((t) => {
      if (t.status === 'Completed') return false;
      if (t.status === 'Blocked' || t.managerReview === 'Escalated') return true;
      const assignee = memberMap.get(t.assigneeId);
      return assignee?.availabilityStatus === 'On Leave';
    }).length;
  }, [data]);

  // Auth Handlers
  const handleSetup = async (payload: {
    fullName: string;
    email: string;
    username: string;
    password: string;
    organizationName: string;
  }) => {
    await api.setupAdmin(payload);
    setAuthStatus((prev) => ({
      ...prev,
      needsSetup: false,
      isAuthenticated: true,
      organizationName: payload.organizationName || prev.organizationName,
    }));
    await refreshBootstrap();
    notify('Senior Manager IT account created.');
  };

  const handleLogin = async (identifier: string, password: string) => {
    await api.login(identifier, password);
    setAuthStatus((prev) => ({
      ...prev,
      needsSetup: false,
      isAuthenticated: true,
    }));
    await refreshBootstrap();
    notify('Signed in successfully.');
  };

  const handleLogout = () => {
    api.logout();
    setData(null);
    setActiveTab('overview');
    setSelectedSiteId('ALL');
    setAuthStatus((prev) => ({ ...prev, isAuthenticated: false }));
  };

  // Operational Handlers
  const handleSaveTask = async (
    payload: Omit<
      DailyTask,
      'id' | 'managerReview' | 'managerComment' | 'history' | 'createdAt' | 'updatedAt'
    >,
    existingId?: string
  ) => {
    if (existingId) {
      await api.updateTask(existingId, payload);
      notify('Task update saved.');
    } else {
      await api.createTask(payload);
      notify('Daily task update logged.');
    }
    await refreshBootstrap();
  };

  const handleQuickUpdateTask = async (id: string, patch: Partial<DailyTask>) => {
    try {
      await api.updateTask(id, patch);
      await refreshBootstrap();
      notify('Task status updated.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update task.', 'err');
    }
  };

  const handleReassignTask = async (
    taskId: string,
    payload: { newAssigneeId: string; reason: string; etaAt?: string }
  ) => {
    await api.reassignTask(taskId, payload);
    await refreshBootstrap();
    notify('Task reassigned and logged to accountability trail.');
  };

  const handleDeleteTask = async (id: string) => {
    try {
      await api.deleteTask(id);
      await refreshBootstrap();
      notify('Task entry deleted.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete task.', 'err');
    }
  };

  const handleSaveProject = async (
    payload: Omit<ItProject, 'id' | 'milestones' | 'updates' | 'updatedAt'>,
    existingId?: string
  ) => {
    if (existingId) {
      await api.updateProject(existingId, payload);
      notify('Project updated.');
    } else {
      await api.createProject(payload);
      notify('IT project created.');
    }
    await refreshBootstrap();
  };

  const handleToggleMilestone = async (
    projectId: string,
    milestoneId: string,
    completed: boolean
  ) => {
    try {
      await api.toggleMilestone(projectId, milestoneId, completed);
      await refreshBootstrap();
      notify('Milestone updated.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update milestone.', 'err');
    }
  };

  const handleAddMilestone = async (
    projectId: string,
    payload: { title: string; ownerId: string; dueDate: string }
  ) => {
    try {
      await api.addMilestone(projectId, payload);
      await refreshBootstrap();
      notify('Milestone added.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add milestone.', 'err');
    }
  };

  const handleDeleteMilestone = async (projectId: string, milestoneId: string) => {
    try {
      await api.deleteMilestone(projectId, milestoneId);
      await refreshBootstrap();
      notify('Milestone removed.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to remove milestone.', 'err');
    }
  };

  const handleAddProjectUpdate = async (
    projectId: string,
    payload: { authorId: string; summary: string; healthSnapshot: ProjectHealth; date: string }
  ) => {
    try {
      await api.addProjectUpdate(projectId, payload);
      await refreshBootstrap();
      notify('Project progress update posted.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to post project update.', 'err');
    }
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await api.deleteProject(id);
      await refreshBootstrap();
      notify('Project deleted.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete project.', 'err');
    }
  };

  const handleCreateSite = async (payload: Omit<Site, 'id' | 'processes'>) => {
    try {
      await api.createSite(payload);
      await refreshBootstrap();
      notify('Site and buildings added.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add site.', 'err');
    }
  };

  const handleUpdateSite = async (id: string, payload: Partial<Site>) => {
    try {
      await api.updateSite(id, payload);
      await refreshBootstrap();
      notify('Site updated.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update site.', 'err');
    }
  };

  const handleDeleteSite = async (id: string) => {
    try {
      await api.deleteSite(id);
      await refreshBootstrap();
      notify('Site removed.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Cannot delete site.', 'err');
    }
  };

  const handleAddBuilding = async (siteId: string, name: string) => {
    try {
      await api.addBuilding(siteId, name);
      await refreshBootstrap();
      notify(`Building "${name}" added.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add building.', 'err');
    }
  };

  const handleRemoveBuilding = async (siteId: string, buildingName: string) => {
    try {
      await api.removeBuilding(siteId, buildingName);
      await refreshBootstrap();
      notify(`Building "${buildingName}" removed.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to remove building.', 'err');
    }
  };

  const handleAddConfigOption = async (group: keyof OpsConfigOptions, value: string) => {
    try {
      await api.addConfigOption(group, value);
      await refreshBootstrap();
      notify(`Option "${value}" added.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add option.', 'err');
    }
  };

  const handleRemoveConfigOption = async (group: keyof OpsConfigOptions, value: string) => {
    try {
      await api.removeConfigOption(group, value);
      await refreshBootstrap();
      notify(`Option "${value}" removed.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to remove option.', 'err');
    }
  };

  const handleCreateProcess = async (siteId: string, payload: Omit<SiteProcess, 'id'>) => {
    try {
      await api.createProcess(siteId, payload);
      await refreshBootstrap();
      notify('Process added to site.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add process.', 'err');
    }
  };

  const handleUpdateProcess = async (
    siteId: string,
    procId: string,
    payload: Partial<SiteProcess>
  ) => {
    try {
      await api.updateProcess(siteId, procId, payload);
      await refreshBootstrap();
      notify('Process updated.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update process.', 'err');
    }
  };

  const handleDeleteProcess = async (siteId: string, procId: string) => {
    try {
      await api.deleteProcess(siteId, procId);
      await refreshBootstrap();
      notify('Process removed.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to remove process.', 'err');
    }
  };

  const handleCreateMember = async (payload: Omit<TeamMember, 'id' | 'active'>) => {
    try {
      await api.createMember(payload);
      await refreshBootstrap();
      notify('Team member added.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add member.', 'err');
    }
  };

  const handleUpdateMember = async (id: string, payload: Partial<TeamMember>) => {
    try {
      const res = await api.updateMember(id, payload);
      await refreshBootstrap();
      if (res.member.availabilityStatus === 'On Leave' && res.affectedOpenTasks > 0) {
        notify(
          `${res.member.name} marked On Leave — ${res.affectedOpenTasks} open task(s) need reassignment.`,
          'err'
        );
      } else {
        notify('Team member availability updated.');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update member.', 'err');
    }
  };

  const handleDeleteMember = async (id: string) => {
    try {
      await api.deleteMember(id);
      await refreshBootstrap();
      notify('Team member removed.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to remove member.', 'err');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
          Loading OpsLedger IT...
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center space-y-3">
          <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Unable to Connect to OpsLedger IT Server
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">{loadError}</p>
          <button
            type="button"
            onClick={checkAuthAndLoad}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Connection</span>
          </button>
        </div>
      </div>
    );
  }

  if (authStatus.needsSetup || !authStatus.isAuthenticated) {
    return (
      <AuthGate
        needsSetup={authStatus.needsSetup}
        organizationName={authStatus.organizationName}
        onSetup={handleSetup}
        onLogin={handleLogin}
      />
    );
  }

  if (!data || !currentUser) {
    return null;
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        organizationName={data.organizationName}
        currentUser={currentUser}
        onOpenChangePassword={() => setShowChangePassword(true)}
        onLogout={handleLogout}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        blockedCount={blockedCount}
        todayCount={todayCount}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-5 sm:px-8 py-3.5 flex items-center justify-between gap-8 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">
                Operations
              </span>
              <span
                className="text-slate-300 dark:text-slate-600 hidden sm:inline"
                aria-hidden="true"
              >
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
                {TAB_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {canReadSetup && (
              <button
                type="button"
                onClick={() => setActiveTab('setup')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'setup'
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Setup & Options</span>
              </button>
            )}
            {canWriteTasks && (
              <button
                type="button"
                onClick={() => {
                  setEditingTask(null);
                  setTaskPrefill(null);
                  setShowTaskModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log Daily Update</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              sites={data.sites}
              team={data.team}
              tasks={data.tasks}
              projects={data.projects}
              selectedSiteId={selectedSiteId}
              onSelectSiteId={setSelectedSiteId}
              onNavigate={setActiveTab}
              onOpenTaskDetail={(t) => {
                setInspectedTask(t);
                setActiveTab('daily');
              }}
              onOpenProjectDetail={(p) => {
                setInspectedProject(p);
                setActiveTab('projects');
              }}
              onReassignTask={(t) => setReassignTargetTask(t)}
              canReassign={canReassignAndManageRoster}
              canSeeTasks={canReadTasks}
              canSeeProjects={canReadProjects}
              canSeeTeamSites={canReadSites || canReadProcesses || canReadRoster}
              canSeeAudit={canReadReports}
              canSeeSetup={canReadSetup}
              canSeeUsers={canReadUsers}
              canSeeEmail={canReadEmail}
            />
          )}

          {activeTab === 'daily' && canReadTasks && (
            <DailyTasksView
              sites={data.sites}
              team={data.team}
              tasks={data.tasks}
              configOptions={data.configOptions}
              selectedSiteId={selectedSiteId}
              onSelectSiteId={setSelectedSiteId}
              onOpenNewTask={(prefill) => {
                setEditingTask(null);
                setTaskPrefill(prefill || null);
                setShowTaskModal(true);
              }}
              onEditTask={(t) => {
                setEditingTask(t);
                setTaskPrefill(null);
                setShowTaskModal(true);
              }}
              onReassignTask={(t) => setReassignTargetTask(t)}
              onQuickUpdateTask={handleQuickUpdateTask}
              onDeleteTask={handleDeleteTask}
              inspectedTask={inspectedTask}
              onInspectTask={setInspectedTask}
              canManageAdmin={canManageTasks}
              canReassign={canReassignAndManageRoster}
              canWriteTasks={canWriteTasks}
              canManageTasks={canManageTasks}
              canExportReports={canExportReports}
            />
          )}

          {activeTab === 'projects' && canReadProjects && (
            <ProjectsView
              sites={data.sites}
              team={data.team}
              projects={data.projects}
              activeMemberId={activeMemberId}
              selectedSiteId={selectedSiteId}
              onSelectSiteId={setSelectedSiteId}
              onOpenNewProject={() => {
                setEditingProject(null);
                setShowProjectModal(true);
              }}
              onEditProject={(p) => {
                setEditingProject(p);
                setShowProjectModal(true);
              }}
              onToggleMilestone={handleToggleMilestone}
              onAddMilestone={handleAddMilestone}
              onDeleteMilestone={handleDeleteMilestone}
              onAddProjectUpdate={handleAddProjectUpdate}
              onDeleteProject={handleDeleteProject}
              inspectedProject={inspectedProject}
              onInspectProject={setInspectedProject}
              canManageAdmin={canManageProjects}
              canEditProjects={canWriteProjects}
              canDeleteProjects={canManageProjects}
              canExportReports={canExportReports}
            />
          )}

          {activeTab === 'team' && (canReadSites || canReadProcesses || canReadRoster) && (
            <TeamSitesView
              sites={data.sites}
              team={data.team}
              tasks={data.tasks}
              configOptions={data.configOptions}
              canManageAdmin={canManageAdmin}
              canManageStructure={canManageSites}
              canManageProcesses={canManageProcesses}
              canManageRoster={canWriteRoster}
              canReadSites={canReadSites}
              canWriteSites={canWriteSites}
              canManageSites={canManageSites}
              canReadProcesses={canReadProcesses}
              canWriteProcesses={canWriteProcesses}
              canManageProcessesDelete={canManageProcessesPerm}
              canReadRoster={canReadRoster}
              canWriteRoster={canWriteRoster}
              canManageRosterDelete={canManageRosterPerm}
              canWriteTasks={canWriteTasks}
              canReassignTasks={canWriteTasks}
              onCreateSite={handleCreateSite}
              onUpdateSite={handleUpdateSite}
              onDeleteSite={handleDeleteSite}
              onAddBuilding={handleAddBuilding}
              onRemoveBuilding={handleRemoveBuilding}
              onCreateProcess={handleCreateProcess}
              onUpdateProcess={handleUpdateProcess}
              onDeleteProcess={handleDeleteProcess}
              onCreateMember={handleCreateMember}
              onUpdateMember={handleUpdateMember}
              onDeleteMember={handleDeleteMember}
              onLogTaskForMember={(member) => {
                setEditingTask(null);
                setTaskPrefill({
                  assigneeId: member.id,
                  siteId: member.siteId,
                  shift: member.shift,
                });
                setShowTaskModal(true);
              }}
              onReassignTask={(t) => setReassignTargetTask(t)}
            />
          )}

          {activeTab === 'audit' && canReadReports && (
            <AuditLogsView
              auditLogs={data.auditLogs}
              sites={data.sites}
              selectedSiteId={selectedSiteId}
              onSelectSiteId={setSelectedSiteId}
              canExportReports={canExportReports}
            />
          )}

          {activeTab === 'setup' && canReadSetup && (
            <MasterSetupView
              organizationName={data.organizationName}
              sites={data.sites}
              team={data.team}
              users={data.users}
              emailSettings={data.emailSettings}
              configOptions={data.configOptions}
              currentUser={currentUser}
              onUpdateOrgName={async (name) => {
                await api.updateOrg(name);
                await refreshBootstrap();
                notify('Organization name updated.');
              }}
              onCreateSite={handleCreateSite}
              onDeleteSite={handleDeleteSite}
              onAddBuilding={handleAddBuilding}
              onRemoveBuilding={handleRemoveBuilding}
              onCreateProcess={handleCreateProcess}
              onDeleteProcess={handleDeleteProcess}
              onCreateMember={handleCreateMember}
              onDeleteMember={handleDeleteMember}
              onAddConfigOption={handleAddConfigOption}
              onRemoveConfigOption={handleRemoveConfigOption}
              onCreateUser={async (payload) => {
                await api.createUser(payload);
                await refreshBootstrap();
                notify('User account created.');
              }}
              onUpdateUser={async (id, payload) => {
                await api.updateUser(id, payload);
                await refreshBootstrap();
                notify('User permissions updated.');
              }}
              onDeleteUser={async (id) => {
                await api.deleteUser(id);
                await refreshBootstrap();
                notify('User account deleted.');
              }}
              onRefresh={refreshBootstrap}
              onNotify={notify}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'users' && canReadUsers && (
            <UserAccessConsoleView
              users={data.users}
              sites={data.sites}
              team={data.team}
              currentUser={currentUser}
              onCreateUser={async (payload) => {
                await api.createUser(payload);
                await refreshBootstrap();
                notify('User account created.');
              }}
              onUpdateUser={async (id, payload) => {
                await api.updateUser(id, payload);
                await refreshBootstrap();
                notify('User account updated.');
              }}
              onDeleteUser={async (id) => {
                await api.deleteUser(id);
                await refreshBootstrap();
                notify('User account deleted.');
              }}
            />
          )}

          {activeTab === 'email' && canReadEmail && (
            <EmailSetupView
              settings={data.emailSettings}
              logs={data.emailLogs}
              users={data.users}
              currentUser={currentUser}
              onRefresh={refreshBootstrap}
              onNotify={notify}
            />
          )}

          {activeTab === 'reports' && canReadReports && (
            <ReportsHostView
              organizationName={data.organizationName}
              sites={data.sites}
              team={data.team}
              tasks={data.tasks}
              projects={data.projects}
              network={data.network}
              currentUser={currentUser}
              onUpdateOrgName={async (name) => {
                await api.updateOrg(name);
                await refreshBootstrap();
                notify('Organization name updated.');
              }}
              onResetDemo={async () => {
                await api.resetDemo();
                await refreshBootstrap();
                notify('Sample BPO dataset restored.');
              }}
            />
          )}
        </main>
      </div>

      {showTaskModal && (
        <TaskModal
          sites={data.sites}
          team={data.team}
          configOptions={data.configOptions}
          activeMemberId={activeMemberId}
          initialTask={editingTask}
          prefill={taskPrefill}
          onClose={() => {
            setShowTaskModal(false);
            setEditingTask(null);
            setTaskPrefill(null);
          }}
          onSave={handleSaveTask}
        />
      )}

      {reassignTargetTask && (
        <ReassignTaskModal
          task={reassignTargetTask}
          sites={data.sites}
          team={data.team}
          onClose={() => setReassignTargetTask(null)}
          onReassign={handleReassignTask}
        />
      )}

      {showProjectModal && (
        <ProjectModal
          sites={data.sites}
          team={data.team}
          initialProject={editingProject}
          onClose={() => {
            setShowProjectModal(false);
            setEditingProject(null);
          }}
          onSave={handleSaveProject}
        />
      )}

      {showChangePassword && (
        <ChangePasswordModal
          onClose={() => setShowChangePassword(false)}
          onChangePassword={async (curr, next) => {
            await api.changePassword(curr, next);
            notify('Password updated.');
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg text-xs font-medium shadow-lg border no-print ${
            toast.tone === 'err'
              ? 'bg-red-700 text-white border-red-800'
              : 'bg-slate-900 dark:bg-blue-600 text-white border-slate-800 dark:border-blue-500'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
