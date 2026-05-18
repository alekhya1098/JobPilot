import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Copy, Users, CheckCircle, XCircle, ToggleLeft, ToggleRight, Loader2, ExternalLink } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuthStore } from '@/store/authStore'
import { recruiterApi } from '@/lib/api'

interface Template {
  template_id: string
  title: string
  job_title: string
  company_name: string
  share_token: string
  is_active: boolean
  submission_count: number
  pass_count: number
  pass_rate: number | null
  created_at: string
}

interface Submission {
  submission_id: string
  candidate_name: string
  candidate_email: string
  overall_score: number
  passed: boolean
  session_id: string
  submitted_at: string
}

export default function RecruiterPage() {
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const [showCreate, setShowCreate] = useState(false)
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null)
  const [form, setForm] = useState({
    title: '',
    job_title: '',
    company_name: '',
    job_description: '',
    interview_type: 'mixed',
    pass_threshold: 70,
    time_limit_minutes: 30,
    instructions: '',
  })

  const { data: templatesData, isLoading } = useQuery({
    queryKey: ['templates', user?.id],
    queryFn: () => recruiterApi.listUserTemplates(user!.id),
    enabled: !!user?.id,
  })

  const { data: submissionsData } = useQuery({
    queryKey: ['submissions', selectedTemplate],
    queryFn: () => recruiterApi.getSubmissions(selectedTemplate!),
    enabled: !!selectedTemplate,
  })

  const createMutation = useMutation({
    mutationFn: () => recruiterApi.createTemplate({ ...form, creator_user_id: user!.id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['templates', user?.id] })
      setShowCreate(false)
      setForm({ title: '', job_title: '', company_name: '', job_description: '', interview_type: 'mixed', pass_threshold: 70, time_limit_minutes: 30, instructions: '' })
      toast.success('Template created! Share the link with candidates.')
    },
    onError: () => toast.error('Failed to create template.'),
  })

  const toggleMutation = useMutation({
    mutationFn: (templateId: string) => recruiterApi.toggleTemplate(templateId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['templates', user?.id] }),
  })

  const templates: Template[] = templatesData?.data ?? []
  const submissions: Submission[] = submissionsData?.data ?? []

  const copyShareLink = (token: string) => {
    const url = `${window.location.origin}/interview/template/${token}`
    navigator.clipboard.writeText(url)
    toast.success('Share link copied!')
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Recruiter Mode</h2>
          <p className="text-gray-400 mt-1">Create interview templates and share with candidates.</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn-primary flex items-center gap-2">
          <Plus size={16} /> New Template
        </button>
      </div>

      {/* Create template form */}
      {showCreate && (
        <div className="card space-y-4">
          <h3 className="font-semibold text-gray-800">Create Interview Template</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Template Title *</label>
              <input className="input" placeholder="Senior Engineer — Round 1" value={form.title}
                onChange={e => setForm({ ...form, title: e.target.value })} />
            </div>
            <div>
              <label className="label">Job Title *</label>
              <input className="input" placeholder="Senior Software Engineer" value={form.job_title}
                onChange={e => setForm({ ...form, job_title: e.target.value })} />
            </div>
            <div>
              <label className="label">Company</label>
              <input className="input" placeholder="Acme Corp" value={form.company_name}
                onChange={e => setForm({ ...form, company_name: e.target.value })} />
            </div>
            <div>
              <label className="label">Interview Type</label>
              <select className="input" value={form.interview_type}
                onChange={e => setForm({ ...form, interview_type: e.target.value })}>
                <option value="mixed">Mixed</option>
                <option value="technical">Technical</option>
                <option value="behavioral">Behavioral</option>
              </select>
            </div>
            <div>
              <label className="label">Pass Threshold (%)</label>
              <input type="number" className="input" min={0} max={100} value={form.pass_threshold}
                onChange={e => setForm({ ...form, pass_threshold: Number(e.target.value) })} />
            </div>
            <div>
              <label className="label">Time Limit (minutes)</label>
              <input type="number" className="input" min={10} max={120} value={form.time_limit_minutes}
                onChange={e => setForm({ ...form, time_limit_minutes: Number(e.target.value) })} />
            </div>
            <div className="col-span-2">
              <label className="label">Job Description</label>
              <textarea className="input min-h-[80px] resize-y" placeholder="Paste JD for personalized questions…"
                value={form.job_description} onChange={e => setForm({ ...form, job_description: e.target.value })} />
            </div>
            <div className="col-span-2">
              <label className="label">Instructions for Candidates</label>
              <textarea className="input min-h-[60px] resize-y"
                placeholder="e.g. This is a 30-minute AI interview. Please find a quiet space…"
                value={form.instructions} onChange={e => setForm({ ...form, instructions: e.target.value })} />
            </div>
          </div>
          <div className="flex gap-3">
            <button onClick={() => createMutation.mutate()} disabled={!form.title || !form.job_title || createMutation.isPending}
              className="btn-primary flex items-center gap-2">
              {createMutation.isPending && <Loader2 size={14} className="animate-spin" />}
              Create Template
            </button>
            <button onClick={() => setShowCreate(false)} className="btn-secondary">Cancel</button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Templates list */}
        <div className="space-y-3">
          <h3 className="font-semibold text-gray-800">Your Templates</h3>
          {isLoading ? (
            <div className="flex items-center justify-center h-32">
              <Loader2 size={20} className="text-indigo-500 animate-spin" />
            </div>
          ) : templates.length === 0 ? (
            <div className="card text-center py-8">
              <p className="text-gray-400 text-sm">No templates yet. Create one to get started.</p>
            </div>
          ) : (
            templates.map(t => (
              <div
                key={t.template_id}
                onClick={() => setSelectedTemplate(t.template_id)}
                className={`card cursor-pointer transition-colors hover:border-gray-200 ${selectedTemplate === t.template_id ? 'border-indigo-300 bg-indigo-50' : ''}`}
              >
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-800 truncate">{t.title}</p>
                    <p className="text-xs text-gray-400">{t.job_title} · {t.company_name}</p>
                  </div>
                  <button
                    onClick={e => { e.stopPropagation(); toggleMutation.mutate(t.template_id) }}
                    className={`shrink-0 ${t.is_active ? 'text-green-400' : 'text-gray-600'}`}
                  >
                    {t.is_active ? <ToggleRight size={22} /> : <ToggleLeft size={22} />}
                  </button>
                </div>

                <div className="flex items-center gap-4 text-xs text-gray-400 mb-3">
                  <span className="flex items-center gap-1"><Users size={12} /> {t.submission_count} candidates</span>
                  {t.pass_rate != null && (
                    <span className={t.pass_rate >= 50 ? 'text-green-400' : 'text-yellow-400'}>
                      {t.pass_rate}% pass rate
                    </span>
                  )}
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={e => { e.stopPropagation(); copyShareLink(t.share_token) }}
                    className="btn-secondary text-xs flex items-center gap-1 py-1 px-2"
                  >
                    <Copy size={12} /> Copy Link
                  </button>
                  <a
                    href={`/interview/template/${t.share_token}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={e => e.stopPropagation()}
                    className="btn-ghost text-xs flex items-center gap-1 py-1 px-2"
                  >
                    <ExternalLink size={12} /> Preview
                  </a>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Submissions panel */}
        <div>
          <h3 className="font-semibold text-gray-800 mb-3">
            {selectedTemplate ? 'Candidate Results' : 'Select a template to view results'}
          </h3>
          {selectedTemplate && (
            <div className="space-y-2">
              {submissions.length === 0 ? (
                <div className="card text-center py-8">
                  <p className="text-gray-400 text-sm">No submissions yet.</p>
                  <p className="text-gray-600 text-xs mt-1">Share the link with candidates to get started.</p>
                </div>
              ) : (
                submissions.map(s => (
                  <div key={s.submission_id} className="card p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-gray-800 truncate">{s.candidate_name}</p>
                        {s.candidate_email && <p className="text-xs text-gray-400">{s.candidate_email}</p>}
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className={`text-lg font-bold ${s.overall_score >= 80 ? 'text-green-400' : s.overall_score >= 60 ? 'text-yellow-400' : 'text-red-400'}`}>
                          {Math.round(s.overall_score)}/100
                        </span>
                        {s.passed
                          ? <CheckCircle size={18} className="text-green-400" />
                          : <XCircle size={18} className="text-red-400" />
                        }
                      </div>
                    </div>
                    {s.session_id && (
                      <a href={`/interview/${s.session_id}/report`} target="_blank" rel="noopener noreferrer"
                        className="text-xs text-indigo-500 hover:text-indigo-600 mt-2 block">
                        View full report →
                      </a>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
