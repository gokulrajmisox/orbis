import { ArrowLeftRight, BarChart3, FileText, GitCompareArrows, LayoutGrid, Settings, TriangleAlert, type LucideIcon } from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
  section: 'Workspace' | 'Records' | 'Insight'
}

export const NAV: NavItem[] = [
  { to: '/app', label: 'Overview', icon: LayoutGrid, end: true, section: 'Workspace' },
  { to: '/app/reconciliation', label: 'Reconciliation', icon: GitCompareArrows, section: 'Workspace' },
  { to: '/app/exceptions', label: 'Exceptions', icon: TriangleAlert, section: 'Workspace' },
  { to: '/app/invoices', label: 'Invoices', icon: FileText, section: 'Records' },
  { to: '/app/transactions', label: 'Transactions', icon: ArrowLeftRight, section: 'Records' },
  { to: '/app/reports', label: 'Reports', icon: BarChart3, section: 'Insight' },
  { to: '/app/settings', label: 'Settings', icon: Settings, section: 'Insight' },
]

export const titleFor = (pathname: string) => {
  const hit = [...NAV].sort((a, b) => b.to.length - a.to.length).find((n) => (n.end ? pathname === n.to || pathname === n.to + '/' : pathname.startsWith(n.to)))
  return hit ?? null
}
