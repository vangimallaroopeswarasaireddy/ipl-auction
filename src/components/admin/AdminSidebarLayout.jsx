import React from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard,
  BarChart3,
  Users,
  Shield,
  UserCog,
  Gavel,
  Radio,
  Bot,
  Bell,
  FileSpreadsheet,
  ClipboardList,
  Activity,
  KeyRound,
  Settings,
  MessageSquare,
  Sun,
  Moon,
  LogOut,
  Home,
  RefreshCw,
} from 'lucide-react';
import {
  SidebarProvider,
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarInset,
  SidebarTrigger,
  ScrollArea,
  Toolbar,
  ToolbarTitle,
  Button,
} from 'glisse';
import { useTheme } from '../../contexts/ThemeContext';
import { hasPermission } from '../../lib/adminApi';

export const ADMIN_NAV_ITEMS = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard, perm: 'dashboard.read', group: 'Core' },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, perm: 'analytics.read', group: 'Core' },
  { id: 'players', label: 'Players', icon: Users, perm: 'players.read', group: 'Catalog & League' },
  { id: 'teams', label: 'Teams', icon: Shield, perm: 'teams.read', group: 'Catalog & League' },
  { id: 'users', label: 'Users', icon: UserCog, perm: 'users.read', group: 'Catalog & League' },
  { id: 'auctions', label: 'Auctions', icon: Gavel, perm: 'auctions.read', group: 'Operations' },
  { id: 'rooms', label: 'Rooms', icon: Radio, perm: 'rooms.read', group: 'Operations' },
  { id: 'ai-bots', label: 'AI Bots', icon: Bot, perm: 'ai.read', group: 'Operations' },
  { id: 'notifications', label: 'Notifications', icon: Bell, perm: 'notifications.manage', group: 'Operations' },
  { id: 'feedbacks', label: 'Feedback', icon: MessageSquare, perm: 'feedback:manage', group: 'Operations' },
  { id: 'reports', label: 'Reports', icon: FileSpreadsheet, perm: 'reports.read', group: 'Governance' },
  { id: 'audit-logs', label: 'Audit Logs', icon: ClipboardList, perm: 'audit.read', group: 'Governance' },
  { id: 'system-health', label: 'System Health', icon: Activity, perm: 'system.read', group: 'Governance' },
  { id: 'permissions', label: 'Permissions', icon: KeyRound, perm: 'admins.manage', group: 'Governance' },
  { id: 'settings', label: 'Settings', icon: Settings, perm: 'settings.manage', group: 'Governance' },
];

const GROUP_ORDER = ['Core', 'Catalog & League', 'Operations', 'Governance'];

export default function AdminSidebarLayout({
  activeTab,
  onSelectTab,
  user,
  onLogout,
  onRefresh,
  refreshing = false,
  pageTitle,
  children,
}) {
  const { isDark, toggleTheme } = useTheme();
  const visibleItems = ADMIN_NAV_ITEMS.filter(
    (item) => !item.perm || hasPermission(user, item.perm)
  );
  const roleBadge = (user?.roles && user.roles[0]) || 'admin';
  const accountLabel = user?.displayName || user?.email || 'Admin';

  return (
    <div
      className="admin-glisse-root"
      data-theme={isDark ? 'dark' : 'light'}
    >
      <div className="admin-glisse-backdrop" data-glisse-backdrop="" aria-hidden="true" />

      <SidebarProvider defaultOpen breakpoint={960}>
        <Sidebar
          aria-label="Admin sidebar navigation"
          collapsible="icon"
          value={activeTab}
          onValueChange={(next) => {
            if (next) onSelectTab(next);
          }}
        >
          <SidebarHeader>
            <div className="flex items-center justify-between gap-2 px-1 py-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <img src="/favicon.svg" alt="IPL Auction Logo" className="w-7 h-7 object-contain shrink-0" />
                <div className="min-w-0 group-data-[collapsible=icon]:hidden">
                  <div className="font-display font-extrabold text-base leading-tight tracking-tight admin-glisse-heading truncate">
                    IPL <span className="text-sky-600 dark:text-[#00D4FF]">Auction</span>
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-sky-600 dark:text-[#00D4FF] truncate">
                    Admin Console
                  </div>
                </div>
              </div>
              <SidebarTrigger aria-label="Toggle admin sidebar" />
            </div>
          </SidebarHeader>

          <ScrollArea bar={72} foot={58}>
            <SidebarContent>
              {GROUP_ORDER.map((group) => {
                const groupItems = visibleItems.filter((i) => i.group === group);
                if (groupItems.length === 0) return null;
                return (
                  <SidebarGroup key={group}>
                    <SidebarGroupLabel>{group}</SidebarGroupLabel>
                    <SidebarGroupContent>
                      <SidebarMenu>
                        {groupItems.map((item) => (
                          <SidebarMenuItem key={item.id}>
                            <SidebarMenuButton
                              value={item.id}
                              tooltip={item.label}
                              aria-current={activeTab === item.id ? 'page' : undefined}
                            >
                              {React.createElement(item.icon, { stroke: 'currentColor' })}
                              <span>{item.label}</span>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        ))}
                      </SidebarMenu>
                    </SidebarGroupContent>
                  </SidebarGroup>
                );
              })}
            </SidebarContent>
          </ScrollArea>

          <SidebarFooter>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  render={<Link to="/" />}
                  tooltip="Back to App"
                >
                  <Home stroke="currentColor" />
                  <span>Back to App</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarFooter>
        </Sidebar>

        <SidebarInset className="relative min-h-screen flex flex-col">
          <div className="admin-glisse-toolbar-wrap">
            <Toolbar
              aria-label="Admin console toolbar"
              items={[
                [
                  {
                    label: 'Refresh',
                    icon: <RefreshCw stroke="currentColor" className={refreshing ? 'animate-spin' : ''} />,
                    disabled: !onRefresh || refreshing,
                    onSelect: () => onRefresh?.(),
                  },
                ],
                <ToolbarTitle
                  key="title"
                  title={pageTitle}
                  subtitle={`${accountLabel} • ${roleBadge.replace('_', ' ').toUpperCase()}`}
                />,
                'spacer',
                [
                  {
                    label: isDark ? 'Switch to light theme' : 'Switch to dark theme',
                    icon: isDark ? <Sun stroke="currentColor" /> : <Moon stroke="currentColor" />,
                    onSelect: () => toggleTheme(),
                  },
                ],
                <Button
                  key="logout"
                  destructive
                  size="sm"
                  icon={<LogOut stroke="currentColor" />}
                  aria-label="Sign out of admin console"
                  onClick={onLogout}
                >
                  <span className="hidden sm:inline">Sign Out</span>
                </Button>,
              ]}
            />
          </div>

          <ScrollArea bar={72} style={{ flex: 1, height: '100vh' }}>
            <main id="main-content" className="admin-glisse-content">
              {children}
            </main>
          </ScrollArea>
        </SidebarInset>
      </SidebarProvider>
    </div>
  );
}
