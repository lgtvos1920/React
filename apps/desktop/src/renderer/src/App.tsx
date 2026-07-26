import type { JSX } from 'react'
import { useState, useEffect, useRef } from 'react'
import { ProjectPicker } from './components/ProjectPicker'
import { BuildCenter } from './components/BuildCenter'
import type { ProjectReport } from '@react-native-migration/contracts'

type ViewState = 'picker' | 'build-center'

export default function App(): JSX.Element {
  const [currentView, setCurrentView] = useState<ViewState>('picker')
  const [scanResults, setScanResults] = useState<ProjectReport | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  
  const [progress, setProgress] = useState(0)
  const [progressMsg, setProgressMsg] = useState('')
  const [isCancelled, setIsCancelled] = useState(false)
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null)
  const operationIdRef = useRef<string | null>(null)
  
  // AbortController for UI lifecycle/subscriptions
  const uiAbortControllerRef = useRef<AbortController | null>(null)
  
  // Is mock mode active?
  const [isMockMode, setIsMockMode] = useState(false)

  useEffect(() => {
    // Check environment (mock mode)
    if (window.migration) {
      window.migration.checkEnvironment?.().then(res => {
         if (res && res.success) setIsMockMode(true)
      }).catch(() => setIsMockMode(false))
    }
  }, [])

  useEffect(() => {
    if (!window.migration) return
    uiAbortControllerRef.current = new AbortController()
    
    const unsubscribe = window.migration.onProgress((data) => {
      if (uiAbortControllerRef.current?.signal.aborted) return
      
      if (data.operationId === operationIdRef.current) {
        setProgress(data.progress)
        setProgressMsg(data.message)
      }
    })
    
    return () => {
      uiAbortControllerRef.current?.abort()
      unsubscribe()
    }
  }, [])

  const handleStartMigration = async (projectId: string, simulateFailure: boolean) => {
    const opId = `op_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    operationIdRef.current = opId
    setActiveProjectId(projectId)
    
    setCurrentView('build-center')
    setErrorMsg(null)
    setScanResults(null)
    setIsCancelled(false)
    setProgress(0)
    setProgressMsg('Initializing...')
    
    if (window.migration) {
      try {
        const result = await window.migration.startPipeline(opId, projectId, simulateFailure)
        if (operationIdRef.current !== opId) return

        if (!result.success || !result.data) {
          setErrorMsg(result.error || 'Unknown error occurred.')
          return
        }
        setScanResults(result.data)
      } catch (err: any) {
        if (operationIdRef.current === opId) {
          setErrorMsg(err.message || 'An error occurred during IPC.')
        }
      }
    }
  }

  const handleCancel = async () => {
    if (operationIdRef.current && window.migration) {
      const opIdToCancel = operationIdRef.current
      operationIdRef.current = null // eagerly clear to stop accepting events/results
      setIsCancelled(true)
      await window.migration.cancelOperation(opIdToCancel)
    }
  }

  const handleRetry = () => {
    if (activeProjectId) {
      handleStartMigration(activeProjectId, false)
    }
  }

  return (
    <div className="layout-container" aria-live="polite">
      {isMockMode && (
        <div className="mock-banner" style={{ background: '#ff9800', color: '#fff', textAlign: 'center', padding: '8px', fontWeight: 'bold' }}>
          MOCK MODE ACTIVE (Development Only)
        </div>
      )}
      <div className="main-content">
        {currentView === 'picker' && <ProjectPicker onStart={handleStartMigration} />}
        {currentView === 'build-center' && (
          <BuildCenter 
            progress={progress} 
            message={progressMsg} 
            onCancel={handleCancel} 
            onRetry={handleRetry}
            results={scanResults}
            error={errorMsg}
            isCancelled={isCancelled}
          />
        )}
      </div>
    </div>
  )
}
