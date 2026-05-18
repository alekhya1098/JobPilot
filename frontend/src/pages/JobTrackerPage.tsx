import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, ExternalLink, Trash2, Loader2, ChevronDown } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuthStore } from '@/store/authStore'
import { jobsApi } from '@/lib/api'

const COLUMNS = [
  { key: 'wishlist',       label: 'Wishlist',       color: 'border-gray-300',   dot: 'bg-gray-400' },
  { key: 'applied',        label: 'Applied',        color: 'border-blue-300',   dot: 'bg-blue-500' },
  { key: 'interview_prep', label: 'Interview Prep', color: 'border-amber-300',  dot: 'bg-amber-500' },
  { key: 'interviewing',   label: 'Interviewing',   color: 'border-purple-300', dot: 'bg-purple-500' },
  { key: 'offer',          label: 'Offer 🎉',       color: 'border-green-300',  dot: 'bg-green-500' },
  { key: 'rejected',       label: 'Rejected',       color: 'border-red-300',    dot: 'bg-red-400' },
]

interface Job {
  id: string
  job_title: string
  company_name: string
  job_url?: string
  location?: string
  salary_range?: string
  fit_score?: string
  status: string
  notes?: string
}

interface AddJobForm {
  job_title: string
  company_name: string
  job_url: string
  location: string
  salary_range: string
  job_description: string
}

const EMPTY_FORM: AddJobForm = {
  job_title: '', company_name: '', job_url: '',
  location: '', salary_range: '', job_description: '',
}

export default function JobTrackerPage() {
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const [showAddForm, setShowAddForm] = useState(false)
  const [form, setForm] = useState<AddJobForm>(EMPTY_FORM)
  const [expandedJob, setExpandedJob] = useState<string | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['jobs', user?.id],
    queryFn: () => jobsApi.list(user!.id),
    enabled: !!user?.id,
  })

  const addMutation = useMutation({
    mutationFn: (jobData: AddJobForm) =>
      jobsApi.create({ ...jobData, user_id: user!.id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs', user?.id] })
      setShowAddForm(false)
      setForm(EMPTY_FORM)
      toast.success('Job added to tracker!')
    },
    onError: () => toast.error('Failed to add job'),
  })

  const updateMutation = useMutation({
    mutationFn: ({ jobId, status }: { jobId: string; status: string }) =>
      jobsApi.update(jobId, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs', user?.id] })
      toast.success('Status updated')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (jobId: string) => jobsApi.delete(jobId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs', user?.id] })
      toast.success('Job removed')
    },
  })

  const jobs: Record<string, Job[]> = data?.data?.jobs ?? {}
  const total: number = data?.data?.total ?? 0

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Job Tracker</h2>
          <p className="text-gray-500 text-sm mt-0.5">{total} jobs tracked</p>
        </div>
        <button onClick={() => setShowAddForm(true)} className="btn-primary flex items-center gap-2">
          <Plus size={16} />
          Add Job
        </button>
      </div>

      {/* Add job form */}
      {showAddForm && (
        <div className="card">
          <h3 className="font-semibold text-gray-800 mb-4">Add New Job</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Job Title *</label>
              <input className="input" placeholder="Senior Engineer" value={form.job_title}
                onChange={(e) => setForm({ ...form, job_title: e.target.value })} />
            </div>
            <div>
              <label className="label">Company *</label>
              <input className="input" placeholder="Acme Corp" value={form.company_name}
                onChange={(e) => setForm({ ...form, company_name: e.target.value })} />
            </div>
            <div>
              <label className="label">Job URL</label>
              <input className="input" placeholder="https://..." value={form.job_url}
                onChange={(e) => setForm({ ...form, job_url: e.target.value })} />
            </div>
            <div>
              <label className="label">Location</label>
              <input className="input" placeholder="Remote / NYC" value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })} />
            </div>
            <div>
              <label className="label">Salary Range</label>
              <input className="input" placeholder="$120k–$160k" value={form.salary_range}
                onChange={(e) => setForm({ ...form, salary_range: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Job Description (for AI fit scoring)</label>
              <textarea className="input min-h-[80px] resize-y" placeholder="Paste JD here…"
                value={form.job_description}
                onChange={(e) => setForm({ ...form, job_description: e.target.value })} />
            </div>
          </div>
          <div className="flex gap-3 mt-4">
            <button
              onClick={() => addMutation.mutate(form)}
              disabled={!form.job_title || !form.company_name || addMutation.isPending}
              className="btn-primary flex items-center gap-2"
            >
              {addMutation.isPending && <Loader2 size={14} className="animate-spin" />}
              Add Job
            </button>
            <button onClick={() => setShowAddForm(false)} className="btn-secondary">Cancel</button>
          </div>
        </div>
      )}

      {/* Kanban board — horizontal scroll on mobile */}
      {isLoading ? (
        <div className="flex items-center justify-center h-48">
          <Loader2 size={24} className="text-indigo-500 animate-spin" />
        </div>
      ) : (
        <div className="overflow-x-auto pb-4 -mx-2 px-2">
          <div className="flex gap-4" style={{ minWidth: `${COLUMNS.length * 272}px` }}>
            {COLUMNS.map(({ key, label, color, dot }) => {
              const columnJobs = jobs[key] ?? []
              return (
                <div key={key} className="w-64 shrink-0">
                  <div className={`flex items-center gap-2 mb-3 pb-2 border-b-2 ${color}`}>
                    <span className={`w-2 h-2 rounded-full ${dot}`} />
                    <span className="text-sm font-semibold text-gray-700">{label}</span>
                    <span className="badge bg-gray-100 text-gray-500 text-xs ml-auto">{columnJobs.length}</span>
                  </div>

                  <div className="space-y-3">
                    {columnJobs.map((job) => (
                      <div key={job.id} className="card p-4 hover:shadow-md hover:border-gray-200 transition-all duration-200">
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-gray-800 truncate">{job.job_title}</p>
                            <p className="text-xs text-gray-500 truncate">{job.company_name}</p>
                          </div>
                          <div className="flex gap-1 shrink-0">
                            {job.job_url && (
                              <a href={job.job_url} target="_blank" rel="noopener noreferrer"
                                className="p-1 text-gray-400 hover:text-gray-600">
                                <ExternalLink size={12} />
                              </a>
                            )}
                            <button onClick={() => deleteMutation.mutate(job.id)}
                              className="p-1 text-gray-300 hover:text-red-500">
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>

                        {job.location && (
                          <p className="text-xs text-gray-400 mb-2">{job.location}</p>
                        )}

                        {job.salary_range && (
                          <p className="text-xs text-gray-400 mb-2">{job.salary_range}</p>
                        )}

                        {job.fit_score && (
                          <div className="mb-2">
                            <span className="badge bg-indigo-50 text-indigo-600 text-xs">
                              {job.fit_score}/100 fit
                            </span>
                          </div>
                        )}

                        {/* Expand notes */}
                        {job.notes && (
                          <div className="mb-2">
                            <button
                              onClick={() => setExpandedJob(expandedJob === job.id ? null : job.id)}
                              className="text-xs text-gray-400 hover:text-gray-600 flex items-center gap-1"
                            >
                              Notes <ChevronDown size={10} className={expandedJob === job.id ? 'rotate-180' : ''} />
                            </button>
                            {expandedJob === job.id && (
                              <p className="text-xs text-gray-500 mt-1 leading-relaxed">{job.notes}</p>
                            )}
                          </div>
                        )}

                        {/* Status mover */}
                        <select
                          value={job.status}
                          onChange={(e) => updateMutation.mutate({ jobId: job.id, status: e.target.value })}
                          className="w-full bg-gray-50 border border-gray-200 text-gray-600 text-xs rounded-lg px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                        >
                          {COLUMNS.map(({ key: k, label: l }) => (
                            <option key={k} value={k}>{l}</option>
                          ))}
                        </select>
                      </div>
                    ))}

                    {columnJobs.length === 0 && (
                      <div className="border-2 border-dashed border-gray-200 rounded-xl p-4 text-center">
                        <p className="text-xs text-gray-400">Empty</p>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
