import {
  CircleHelp,
  Bell,
  Bot,
  Cable,
  Gauge,
  Languages,
  LayoutDashboard,
  Megaphone,
  MessageCircleMore,
  Search,
  Settings,
  Tags,
  UserRoundSearch,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'

export interface NavigationItem {
  label: string
  path: string
  icon: LucideIcon
  description: string
}

export const navigationItems: NavigationItem[] = [
  {
    label: 'Overview',
    path: '/',
    icon: LayoutDashboard,
    description: 'Operational overview and database-derived performance metrics.',
  },
  {
    label: 'Lead Discovery',
    path: '/lead-discovery',
    icon: Search,
    description: 'Create a discovery campaign and add supported YouTube video URLs.',
  },
  {
    label: 'Campaigns',
    path: '/campaigns',
    icon: Megaphone,
    description: 'Manage campaign schedules, videos, checkpoints and scan history.',
  },
  {
    label: 'Engagements',
    path: '/potential-engagements',
    icon: UserRoundSearch,
    description: 'Review qualified campaign comments before first-reply action.',
  },
  {
    label: 'People',
    path: '/people',
    icon: UsersRound,
    description: 'Browse canonical YouTube identities and engagement history.',
  },
  {
    label: 'Conversations',
    path: '/conversations',
    icon: MessageCircleMore,
    description: 'Respond in thread-scoped timelines after a person replies.',
  },
  {
    label: 'Notifications',
    path: '/notifications',
    icon: Bell,
    description: 'Review integration, scan and conversation events.',
  },
  {
    label: 'Keyword Management',
    path: '/keyword-management',
    icon: Tags,
    description: 'Manage immutable multilingual keyword-profile versions.',
  },
  {
    label: 'AI Control Centre',
    path: '/ai-control-centre',
    icon: Bot,
    description: 'Control approved free-only AI providers and usage.',
  },
  {
    label: 'Translation Settings',
    path: '/translation-settings',
    icon: Languages,
    description: 'Configure translation independently from AI processing.',
  },
  {
    label: 'YouTube Connection',
    path: '/youtube-connection',
    icon: Cable,
    description: 'Connect and verify the YouTube account used by the workspace.',
  },
  {
    label: 'Quota Guard',
    path: '/quota-guard',
    icon: Gauge,
    description: 'Inspect estimated YouTube usage, reservations and controls.',
  },
  {
    label: 'Settings',
    path: '/settings',
    icon: Settings,
    description: 'Manage workspace-level application defaults and preferences.',
  },
  {
    label: 'Help & Setup',
    path: '/help',
    icon: CircleHelp,
    description: 'Setup checklist and guided example.',
  },
]
