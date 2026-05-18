import { useState, useEffect } from 'react'
import {
  Upload, X, Loader2, CheckCircle, Target, Wand2,
  ChevronDown, ChevronUp, Sparkles, Copy, RefreshCw, Trash2, FileText, Clock,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuthStore } from '@/store/authStore'
import { resumeApi } from '@/lib/api'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { formatDistanceToNow } from 'date-fns'

interface ResumeData {
  resume_id: string
  candidate_name: string
  candidate_level: string
  experience_years: number
  skills: string[]
  strengths: string[]
  weak_areas: string[]
}

interface JDMatchData {
  fit_score: number
  matched_keywords: string[]
  skills_gap: string[]
  strengths_for_role: string[]
  concerns: string[]
  recommendation: string
}

interface BulletRewrite {
  company: string
  title: string
  original: string
  rewritten: string
  improvement: string
}

const levelColors: Record<string, string> = {
  junior: 'bg-blue-100 text-blue-700',
  mid: 'bg-purple-100 text-purple-700',
  senior: 'bg-orange-100 text-orange-700',
  staff: 'bg-red-100 text-red-700',
}

function ScoreRing({ score }: { score: number }) {
  const color =
    score >= 80 ? '#16a34a' : score >= 60 ? '#d97706' : '#dc2626'
  const r = 36
  const circ = 2 * Math.PI * r
  const dash = (score / 100) * circ

  return (
    <div className="relative w-24 h-24 flex items-center justify-center">
      <svg width="96" height="96" className="-rotate-90">
        <circle cx="48" cy="48" r={r} fill="none" stroke="#f1f5f9" strokeWidth="8" />
        <circle
          cx="48" cy="48" r={r} fill="none"
          stroke={color} strokeWidth="8"
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
          style={{ transition: 'stroke-dasharray 0.8s ease' }}
        />
      </svg>
      <div className="absolute text-center">
        <p className="text-xl font-bold text-gray-800 leading-none">{score}</p>
        <p className="text-xs text-gray-400">/100</p>
      </div>
    </div>
  )
}

export default function ResumeAnalyzerPage() {
  const { user } = useAuthStore()
  const queryClient = useQueryClient()

  const [resumeFile, setResumeFile] = useState<File | null>(null)
  const [resumeData, setResumeData] = useState<ResumeData | null>(null)
  const [uploading, setUploading] = useState(false)

  const [jdText, setJdText] = useState('')
  const [matchData, setMatchData] = useState<JDMatchData | null>(null)
  const [matching, setMatching] = useState(false)

  const [rewrites, setRewrites] = useState<BulletRewrite[]>([])
  const [rewriting, setRewriting] = useState(false)
  const [expanded, setExpanded] = useState<Set<number>>(new Set())

  // ── Saved resumes list ─────────────────────────────────────────────────────
  const { data: savedResumesData } = useQuery({
    queryKey: ['resumes', user?.id],
    queryFn: () => resumeApi.list(user!.id),
    enabled: !!user?.id,
  })
  const savedResumes: Array<{
    resume_id: string; filename: string; candidate_name: string;
    candidate_level: string; experience_years: number; skills: string[]; created_at: string
  }> = savedResumesData?.data ?? []

  const deleteMutation = useMutation({
    mutationFn: (resumeId: string) => resumeApi.delete(resumeId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['resumes', user?.id] })
      toast.success('Resume deleted')
    },
    onError: () => toast.error('Failed to delete resume'),
  })

  // ── Auto-rewrite on upload ─────────────────────────────────────────────────
  useEffect(() => {
    if (resumeData?.resume_id) {
      runRewrites(resumeData.resume_id, '')
    }
  }, [resumeData?.resume_id]) // eslint-disable-line

  const runRewrites = async (resumeId: string, jd: string) => {
    setRewriting(true)
    try {
      const res = await resumeApi.rewriteBullets(resumeId, jd)
      const results: BulletRewrite[] = res.data.rewrites ?? []
      setRewrites(results)
      setExpanded(new Set(results.map((_, i) => i)))
    } catch {
      // silent — user can retry manually
    } finally {
      setRewriting(false)
    }
  }

  // ── Upload ─────────────────────────────────────────────────────────────────
  const handleUpload = async (file: File) => {
    if (!user) return
    setResumeFile(file)
    setUploading(true)
    setResumeData(null)
    setMatchData(null)
    setRewrites([])
    const t = toast.loading('Parsing resume…')
    try {
      const res = await resumeApi.upload(file, user.id)
      setResumeData(res.data)
      queryClient.invalidateQueries({ queryKey: ['resumes', user.id] })
      toast.dismiss(t)
      toast.success(`Parsed — ${res.data.candidate_level} level`)
    } catch {
      toast.dismiss(t)
      toast.error('Failed to parse resume.')
    } finally {
      setUploading(false)
    }
  }

  // ── ATS match ──────────────────────────────────────────────────────────────
  const handleMatch = async () => {
    if (!resumeData || !jdText.trim()) return
    setMatching(true)
    try {
      const res = await resumeApi.matchJD(resumeData.resume_id, jdText)
      setMatchData(res.data)
      // Re-run rewrites with JD context
      runRewrites(resumeData.resume_id, jdText)
      toast.success('ATS score calculated — bullets re-optimized for this JD')
    } catch {
      toast.error('Failed to analyze match.')
    } finally {
      setMatching(false)
    }
  }

  const toggleExpand = (i: number) =>
    setExpanded(prev => {
      const next = new Set(prev)
      next.has(i) ? next.delete(i) : next.add(i)
      return next
    })

  const copyAll = () => {
    const text = rewrites
      .map(r => `${r.company} — ${r.title}\nOriginal:  ${r.original}\nRewritten: ${r.rewritten}`)
      .join('\n\n')
    navigator.clipboard.writeText(text)
    toast.success('All rewrites copied!')
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Page header */}
      <div>
        <h2 className="text-xl font-bold text-gray-800">Resume Analyzer</h2>
        <p className="text-gray-500 mt-1">
          Upload your resume to get an ATS score against any job description and AI-rewritten bullet points.
        </p>
      </div>

      {/* ── Saved resumes ─────────────────────────────────────────────────── */}
      {savedResumes.length > 0 && (
        <div className="card">
          <h3 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
            <FileText size={16} className="text-indigo-500" />
            Your Resumes
            <span className="text-gray-400 font-normal text-sm">({savedResumes.length})</span>
          </h3>
          <div className="space-y-2">
            {savedResumes.map(r => (
              <div key={r.resume_id}
                className="flex items-center gap-3 p-3 rounded-xl border border-gray-100/80 hover:bg-gray-50 transition-colors">
                <div className="w-8 h-8 bg-indigo-50 rounded-lg flex items-center justify-center shrink-0">
                  <FileText size={14} className="text-indigo-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800 truncate">{r.filename}</p>
                  <p className="text-xs text-gray-400 flex items-center gap-1">
                    <Clock size={10} />
                    {r.created_at ? formatDistanceToNow(new Date(r.created_at), { addSuffix: true }) : ''}
                    {r.candidate_level && <span className="ml-1 badge bg-gray-100 text-gray-500">{r.candidate_level}</span>}
                  </p>
                </div>
                <button
                  onClick={() => deleteMutation.mutate(r.resume_id)}
                  disabled={deleteMutation.isPending}
                  className="p-1.5 text-gray-300 hover:text-red-500 transition-colors"
                  title="Delete resume"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Upload + JD side by side ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

        {/* Upload */}
        <div className="card space-y-4">
          <h3 className="font-semibold text-gray-800">1. Upload Resume</h3>

          {!resumeFile ? (
            <label className="flex flex-col items-center justify-center border-2 border-dashed border-gray-200 rounded-xl p-8 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/50 transition-colors">
              <Upload size={26} className="text-gray-400 mb-2" />
              <p className="text-sm text-gray-500">Drop PDF or TXT here, or click</p>
              <p className="text-xs text-gray-400 mt-1">Max 10 MB</p>
              <input
                type="file" accept=".pdf,.txt" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) handleUpload(f) }}
              />
            </label>
          ) : (
            <div className="flex items-center gap-3 bg-gray-50 border border-gray-200 rounded-xl p-4">
              {uploading
                ? <Loader2 size={18} className="text-indigo-500 animate-spin" />
                : <CheckCircle size={18} className="text-green-500" />
              }
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-800 truncate">{resumeFile.name}</p>
                {uploading
                  ? <p className="text-xs text-indigo-500">Parsing…</p>
                  : rewriting
                  ? <p className="text-xs text-purple-500 flex items-center gap-1">
                      <Sparkles size={10} /> Rewriting bullets…
                    </p>
                  : <p className="text-xs text-green-600">Ready</p>
                }
              </div>
              <button
                onClick={() => { setResumeFile(null); setResumeData(null); setMatchData(null); setRewrites([]) }}
                className="text-gray-400 hover:text-gray-600"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {/* Candidate summary */}
          {resumeData && (
            <div className="space-y-3 pt-2 border-t border-gray-100/80">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-semibold text-gray-800">{resumeData.candidate_name}</p>
                  <p className="text-xs text-gray-500">{resumeData.experience_years} yrs experience</p>
                </div>
                <span className={`badge ${levelColors[resumeData.candidate_level] ?? 'bg-gray-100 text-gray-600'}`}>
                  {resumeData.candidate_level}
                </span>
              </div>

              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">Skills</p>
                <div className="flex flex-wrap gap-1.5">
                  {resumeData.skills.slice(0, 12).map(s => (
                    <span key={s} className="badge bg-gray-100 text-gray-600 text-xs">{s}</span>
                  ))}
                  {resumeData.skills.length > 12 && (
                    <span className="badge bg-gray-100 text-gray-400 text-xs">+{resumeData.skills.length - 12}</span>
                  )}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">Strengths</p>
                <ul className="space-y-1">
                  {resumeData.strengths.slice(0, 3).map((s, i) => (
                    <li key={i} className="text-xs text-gray-600 flex items-start gap-1.5">
                      <span className="text-green-500 mt-0.5">✓</span>{s}
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">Growth Areas</p>
                <ul className="space-y-1">
                  {resumeData.weak_areas.slice(0, 3).map((w, i) => (
                    <li key={i} className="text-xs text-gray-600 flex items-start gap-1.5">
                      <span className="text-amber-500 mt-0.5">→</span>{w}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* ATS check */}
        <div className="card space-y-4">
          <h3 className="font-semibold text-gray-800 flex items-center gap-2">
            <Target size={16} className="text-indigo-500" />
            2. ATS Score Check
          </h3>

          <textarea
            value={jdText}
            onChange={e => setJdText(e.target.value)}
            placeholder="Paste the job description here to check your ATS match score and re-optimize your bullets for that role…"
            className="input min-h-[140px] resize-y text-sm"
            disabled={!resumeData}
          />

          <button
            onClick={handleMatch}
            disabled={!resumeData || !jdText.trim() || matching || rewriting}
            className="btn-primary w-full flex items-center justify-center gap-2"
          >
            {matching
              ? <><Loader2 size={15} className="animate-spin" /> Analyzing…</>
              : <><Target size={15} /> Check ATS Score</>
            }
          </button>

          {/* Score result */}
          {matchData && (
            <div className="space-y-4 pt-3 border-t border-gray-100/80">
              <div className="flex items-center gap-5">
                <ScoreRing score={matchData.fit_score} />
                <div>
                  <p className={`text-lg font-bold ${
                    matchData.fit_score >= 80 ? 'text-green-600' :
                    matchData.fit_score >= 60 ? 'text-amber-600' : 'text-red-500'
                  }`}>{matchData.recommendation}</p>
                  <p className="text-xs text-gray-400 mt-0.5">ATS compatibility score</p>
                </div>
              </div>

              {matchData.matched_keywords.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">✓ Matched Keywords</p>
                  <div className="flex flex-wrap gap-1.5">
                    {matchData.matched_keywords.map(kw => (
                      <span key={kw} className="badge bg-green-100 text-green-700 text-xs">{kw}</span>
                    ))}
                  </div>
                </div>
              )}

              {matchData.skills_gap.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">✗ Missing Keywords</p>
                  <div className="flex flex-wrap gap-1.5">
                    {matchData.skills_gap.map(skill => (
                      <span key={skill} className="badge bg-red-100 text-red-600 text-xs">{skill}</span>
                    ))}
                  </div>
                </div>
              )}

              {matchData.concerns.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">⚠ Concerns</p>
                  <ul className="space-y-1">
                    {matchData.concerns.map((c, i) => (
                      <li key={i} className="text-xs text-gray-500 flex items-start gap-1.5">
                        <span className="text-amber-500 mt-0.5 shrink-0">!</span>{c}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Bullet Rewrites ──────────────────────────────────────────────── */}
      {(rewriting || rewrites.length > 0) && (
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <Wand2 size={18} className="text-indigo-500" />
              <h3 className="font-semibold text-gray-800">
                AI Bullet Rewrites
                {!rewriting && <span className="text-gray-400 font-normal text-sm ml-2">({rewrites.length} bullets)</span>}
              </h3>
              {rewriting && (
                <span className="text-sm text-purple-500 flex items-center gap-1.5">
                  <Loader2 size={13} className="animate-spin" />
                  {jdText ? 'Re-optimizing for this JD…' : 'Rewriting with STAR method…'}
                </span>
              )}
            </div>
            {!rewriting && rewrites.length > 0 && (
              <div className="flex items-center gap-2">
                <button onClick={() => resumeData && runRewrites(resumeData.resume_id, jdText)}
                  className="btn-ghost text-xs flex items-center gap-1 py-1 px-2" title="Regenerate rewrites">
                  <RefreshCw size={12} /> Re-run
                </button>
                <button onClick={copyAll} className="btn-secondary text-xs flex items-center gap-1 py-1 px-2">
                  <Copy size={12} /> Copy all
                </button>
              </div>
            )}
          </div>

          {rewriting ? (
            <div className="space-y-2">
              {[1, 2, 3, 4, 5].map(i => (
                <div key={i} className="h-11 bg-gray-100 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              {(() => {
                const groups: Record<string, { title: string; items: { rewrite: BulletRewrite; idx: number }[] }> = {}
                rewrites.forEach((r, i) => {
                  const key = r.company || 'Other'
                  if (!groups[key]) groups[key] = { title: r.title, items: [] }
                  groups[key].items.push({ rewrite: r, idx: i })
                })
                return Object.entries(groups).map(([company, group]) => (
                  <div key={company} className="mb-5">
                    <div className="flex items-center gap-2 mb-2">
                      <p className="text-sm font-semibold text-gray-800">{company}</p>
                      <span className="text-xs text-gray-400">·</span>
                      <p className="text-xs text-gray-500">{group.title}</p>
                    </div>
                    <div className="space-y-2">
                      {group.items.map(({ rewrite: r, idx: i }) => (
                        <div key={i} className="border border-gray-100/80 rounded-xl overflow-hidden">
                          <button onClick={() => toggleExpand(i)}
                            className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left">
                            <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-600 text-xs flex items-center justify-center shrink-0 font-bold">{i + 1}</span>
                            <span className="flex-1 text-sm text-gray-600 truncate">{expanded.has(i) ? r.original : r.rewritten}</span>
                            {expanded.has(i) ? <ChevronUp size={15} className="text-gray-400 shrink-0" /> : <ChevronDown size={15} className="text-gray-400 shrink-0" />}
                          </button>
                          {expanded.has(i) && (
                            <div className="border-t border-gray-100/80 px-4 py-4 space-y-3 bg-gray-50">
                              <div className="grid grid-cols-2 gap-4">
                                <div>
                                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">Original</p>
                                  <p className="text-sm text-gray-500 leading-relaxed">{r.original}</p>
                                </div>
                                <div>
                                  <p className="text-xs font-semibold text-green-600 uppercase tracking-wide mb-1.5">AI Rewrite ✦</p>
                                  <p className="text-sm text-green-700 font-medium leading-relaxed">{r.rewritten}</p>
                                </div>
                              </div>
                              <div className="bg-indigo-50 border border-indigo-100 rounded-lg px-3 py-2">
                                <p className="text-xs text-indigo-600">💡 {r.improvement}</p>
                              </div>
                              <button onClick={() => { navigator.clipboard.writeText(r.rewritten); toast.success('Copied!') }}
                                className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-gray-600 transition-colors">
                                <Copy size={12} /> Copy rewritten bullet
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              })()}
            </>
          )}
        </div>
      )}
    </div>
  )
}
