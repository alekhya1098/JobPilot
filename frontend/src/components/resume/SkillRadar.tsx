import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  Radar,
  ResponsiveContainer,
  Tooltip,
} from 'recharts'

interface SkillRadarProps {
  scores: {
    technical_depth?: number
    communication_clarity?: number
    problem_solving?: number
    culture_fit?: number
    star_method_usage?: number
  }
}

export default function SkillRadar({ scores }: SkillRadarProps) {
  const data = [
    { subject: 'Technical', value: scores.technical_depth ?? 0 },
    { subject: 'Communication', value: scores.communication_clarity ?? 0 },
    { subject: 'Problem Solving', value: scores.problem_solving ?? 0 },
    { subject: 'Culture Fit', value: scores.culture_fit ?? 0 },
    { subject: 'STAR Method', value: scores.star_method_usage ?? 0 },
  ]

  return (
    <ResponsiveContainer width="100%" height={280}>
      <RadarChart data={data}>
        <PolarGrid stroke="#e2e8f0" />
        <PolarAngleAxis
          dataKey="subject"
          tick={{ fill: '#64748b', fontSize: 12 }}
        />
        <Radar
          name="Score"
          dataKey="value"
          stroke="#6366f1"
          fill="#6366f1"
          fillOpacity={0.15}
          strokeWidth={2}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            color: '#1e293b',
            boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)',
          }}
          formatter={(value: number) => [`${value}/100`, 'Score']}
        />
      </RadarChart>
    </ResponsiveContainer>
  )
}
