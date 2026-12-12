// [CodeFlow · frontend Studio]
// Icon cho từng loại node workflow.

import { CircleHelp, Database, GitBranch, MessageSquare, Navigation, Repeat, Timer, Variable, Workflow } from 'lucide-react'

/** Icon của từng loại node workflow (palette và node trên canvas). */
export function NodeIcon({ type, size = 14 }: { type: string; size?: number }) {
  switch (type) {
    case 'callApi':
      return <Database size={size} aria-hidden />
    case 'condition':
      return <GitBranch size={size} aria-hidden />
    case 'navigate':
      return <Navigation size={size} aria-hidden />
    case 'showMessage':
      return <MessageSquare size={size} aria-hidden />
    case 'confirm':
      return <CircleHelp size={size} aria-hidden />
    case 'setVariable':
      return <Variable size={size} aria-hidden />
    case 'delay':
      return <Timer size={size} aria-hidden />
    case 'forEach':
      return <Repeat size={size} aria-hidden />
    default:
      return <Workflow size={size} aria-hidden />
  }
}
