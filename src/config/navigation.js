import {
  ArrowLeftRight,
  Bell,
  FileBarChart,
  FolderTree,
  LayoutDashboard,
  LifeBuoy,
  Package,
  ReceiptText,
  Settings,
  ShoppingCart,
  Truck,
  UsersRound,
} from 'lucide-react'

import CategoriesPage from '@/pages/CategoriesPage'
import DashboardPage from '@/pages/DashboardPage'
import HelpSupportPage from '@/pages/HelpSupportPage'
import NotificationsPage from '@/pages/NotificationsPage'
import ProductsPage from '@/pages/ProductsPage'
import PurchasesPage from '@/pages/PurchasesPage'
import ReportsPage from '@/pages/ReportsPage'
import SalesPage from '@/pages/SalesPage'
import SettingsPage from '@/pages/SettingsPage'
import StockMovementsPage from '@/pages/StockMovementsPage'
import SuppliersPage from '@/pages/SuppliersPage'
import TeamPage from '@/pages/TeamPage'


//  Single source of truth for both the sidebar navigation and the router.
//  To add a module: create its page under src/pages, then append an entry here.
 
//  An entry may declare `requires: '<capability>'`, and `ProtectedRoute` will refuse the
//  screen with the roster's own answer. Nothing declares one today: each of those pages is
//  readable by every member and refuses its *writes* inside its service, which is where the
//  capability is checked again by PostgreSQL. A route requirement that no deeper layer
//  repeats would be the frontend-only permission check this app exists to avoid, so the key
//  is a seam for the release that makes a read conditional — not a decoration.
 
export const primaryNav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, component: DashboardPage, end: true },
  { to: '/products', label: 'Products', icon: Package, component: ProductsPage },
  { to: '/categories', label: 'Categories', icon: FolderTree, component: CategoriesPage },
  { to: '/stock-movements', label: 'Stock Movements', icon: ArrowLeftRight, component: StockMovementsPage },
  { to: '/sales', label: 'Sales', icon: ReceiptText, component: SalesPage },
  { to: '/purchases', label: 'Purchases', icon: ShoppingCart, component: PurchasesPage },
  { to: '/suppliers', label: 'Suppliers', icon: Truck, component: SuppliersPage },
  { to: '/reports', label: 'Reports', icon: FileBarChart, component: ReportsPage },
  // The unread badge is injected by the sidebar from useInbox().
  { to: '/notifications', label: 'Notifications', icon: Bell, component: NotificationsPage },
]

export const secondaryNav = [
  { to: '/team', label: 'Team', icon: UsersRound, component: TeamPage },
  { to: '/settings', label: 'Settings', icon: Settings, component: SettingsPage },
  { to: '/help', label: 'Help & Support', icon: LifeBuoy, component: HelpSupportPage },
]


//  The screens a session may reach with no active membership row.

//  `ProtectedRoute` shuts everything else, because a register that answers to nobody reads
//  as an empty workspace. These three stay open on purpose: the roster shows who could add
//  you, the account card is where the address a roster matches against gets fixed, and help
//  explains the rule. The first two are read-only in that state — the services behind them
//  refuse every write without an actor — so opening them reveals a rule rather than granting
//  a reach.
 
export const openRoutes = ['/settings', '/team', '/help']
export const navigation = [...primaryNav, ...secondaryNav]
