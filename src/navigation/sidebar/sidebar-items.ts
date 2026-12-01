import {
  Bookmark,
  BriefcaseBusiness,
  CircleUser,
  DatabaseZap,
  LayoutDashboard,
  LineChart,
  type LucideIcon,
  Route,
  ShieldCheck,
  Users,
} from "lucide-react";

export type NavBadge = "new" | "updated" | "soon";

export interface NavSubItem {
  id: string;
  title: string;
  url: string;
  icon?: LucideIcon;
  badge?: NavBadge;
  disabled?: boolean;
  newTab?: boolean;
}

interface NavItemBase {
  id: string;
  title: string;
  icon?: LucideIcon;
  badge?: NavBadge;
  disabled?: boolean;
  newTab?: boolean;
}

export interface NavMainLinkItem extends NavItemBase {
  url: string;
  subItems?: never;
}

export interface NavMainParentItem extends NavItemBase {
  subItems: NavSubItem[];
}

export type NavMainItem = NavMainLinkItem | NavMainParentItem;

export interface NavGroup {
  id: number;
  label?: string;
  adminOnly?: boolean; // shown only to admins (the pages check the role themselves too)
  items: NavMainItem[];
}

export const sidebarItems: NavGroup[] = [
  {
    id: 1,
    label: "Platform",
    items: [
      { id: "overview", title: "Overview", url: "/dashboard", icon: LayoutDashboard },
      { id: "jobs", title: "Job offers", url: "/dashboard/jobs", icon: BriefcaseBusiness },
      { id: "trends", title: "Trends", url: "/dashboard/trends", icon: LineChart, badge: "new" },
      { id: "saved", title: "Saved", url: "/dashboard/saved", icon: Bookmark },
    ],
  },
  {
    id: 2,
    label: "Career",
    items: [
      { id: "roadmap", title: "AI career roadmap", url: "/dashboard/roadmap", icon: Route, badge: "new" },
      { id: "profile", title: "Profile", url: "/dashboard/profile", icon: CircleUser },
    ],
  },
  {
    id: 3,
    label: "Administration",
    adminOnly: true,
    items: [
      { id: "admin", title: "Overview", url: "/dashboard/admin", icon: ShieldCheck },
      { id: "admin-users", title: "Users", url: "/dashboard/admin/users", icon: Users },
      { id: "admin-import", title: "Data import", url: "/dashboard/admin/import", icon: DatabaseZap },
    ],
  },
];

export const navGroupsFor = (role: string) => sidebarItems.filter((g) => !g.adminOnly || role === "ADMIN");
