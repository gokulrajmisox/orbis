import { Area, AreaChart, ResponsiveContainer } from 'recharts'
import type { ActivityPoint } from '../data/types'

export default function LandingClarityChart({ data }: { data: ActivityPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="landing-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4d4fd6" stopOpacity={0.25} />
            <stop offset="100%" stopColor="#4d4fd6" stopOpacity={0.0} />
          </linearGradient>
        </defs>
        <Area type="monotone" dataKey="matched" stroke="#4d4fd6" strokeWidth={2} fill="url(#landing-grad)" isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}
