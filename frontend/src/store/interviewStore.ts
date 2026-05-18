import { create } from 'zustand'

export interface Message {
  id: string
  role: 'interviewer' | 'candidate' | 'coach'
  content: string
  coachingHint?: string
  timestamp: Date
}

interface InterviewState {
  sessionId: string | null
  messages: Message[]
  currentTone: string
  phase: string
  isComplete: boolean
  isLoading: boolean
  coachingHint: string
  isVoiceMode: boolean

  setSession: (sessionId: string) => void
  addMessage: (message: Omit<Message, 'id' | 'timestamp'>) => void
  setMessages: (messages: Message[]) => void
  setLoading: (loading: boolean) => void
  setCoachingHint: (hint: string) => void
  setPhase: (phase: string) => void
  setTone: (tone: string) => void
  setComplete: (complete: boolean) => void
  toggleVoiceMode: () => void
  reset: () => void
}

let messageCounter = 0

export const useInterviewStore = create<InterviewState>((set) => ({
  sessionId: null,
  messages: [],
  currentTone: 'professional',
  phase: 'intro',
  isComplete: false,
  isLoading: false,
  coachingHint: '',
  isVoiceMode: false,

  setSession: (sessionId) => set({ sessionId }),

  addMessage: (message) =>
    set((state) => ({
      messages: [
        ...state.messages,
        {
          ...message,
          id: `msg-${++messageCounter}-${Date.now()}`,
          timestamp: new Date(),
        },
      ],
    })),

  setMessages: (messages) => set({ messages }),

  setLoading: (isLoading) => set({ isLoading }),
  setCoachingHint: (coachingHint) => set({ coachingHint }),
  setPhase: (phase) => set({ phase }),
  setTone: (currentTone) => set({ currentTone }),
  setComplete: (isComplete) => set({ isComplete }),
  toggleVoiceMode: () => set((state) => ({ isVoiceMode: !state.isVoiceMode })),

  reset: () =>
    set({
      sessionId: null,
      messages: [],
      currentTone: 'professional',
      phase: 'intro',
      isComplete: false,
      isLoading: false,
      coachingHint: '',
    }),
}))
