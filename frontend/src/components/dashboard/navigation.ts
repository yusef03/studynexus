import { BookOpen, CalendarDays, LayoutDashboard, ListTodo, Route, ScrollText, Settings, Wallet } from "lucide-react";

export const SEITEN = [
  { key: "overview", pfad: "", Icon: LayoutDashboard },
  { key: "studyPlan", pfad: "/study-plan", Icon: Route },
  { key: "modules", pfad: "/modules", Icon: BookOpen },
  { key: "schedule", pfad: "/schedule", Icon: CalendarDays },
  { key: "kanban", pfad: "/kanban", Icon: ListTodo },
  { key: "fees", pfad: "/fees", Icon: Wallet },
  { key: "poUebersicht", pfad: "/po-uebersicht", Icon: ScrollText },
  { key: "settings", pfad: "/settings", Icon: Settings },
] as const;
