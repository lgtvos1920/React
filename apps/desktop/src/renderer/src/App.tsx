import type { JSX } from 'react'
import { useState, useEffect, useRef } from 'react'
import { ProjectPicker } from './components/ProjectPicker'
import { LoadingView } from './components/LoadingView'
import { Dashboard } from './components/Dashboard'
import type { ProjectReport } from '@react-native-migration/contracts'

type ViewState = 'picker' | 'loading' | 'dashboard'

export default function App(): JSX.Element {
  const [currentView, setCurrentView] = useState<ViewState>('picker')
  const [scanResults, setScanResults] = useState<ProjectReport | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  
  const [progress, setProgress] = useState(0)
  const [progressMsg, setProgressMsg] = useState('')
  const operationIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (!window.migration) return
    const unsubscribe = window.migration.onProgress((data) => {
      if (data.operationId === operationIdRef.current) {
        setProgress(data.progress)
        setProgressMsg(data.message)
      }
    })
    return () => unsubscribe()
  }, [])

  const handleStartMigration = async (projectId: string, simulateFailure: boolean) => {
    const opId = `op_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    operationIdRef.current = opId
    
    setCurrentView('loading')
    setErrorMsg(null)
    setScanResults(null)
    setProgress(0)
    setProgressMsg('Initializing...')
    
    if (window.migration) {
      try {
        const result = await window.migration.scanProject(opId, projectId, simulateFailure)
        // If the operation was cancelled in the meantime, ignore this result
        if (operationIdRef.current !== opId) return

        if (!result.success || !result.data) {
          setErrorMsg(result.error || 'Unknown error occurred.')
          setCurrentView('dashboard')
          return
        }
        setScanResults(result.data)
      } catch (err: any) {
        if (operationIdRef.current === opId) {
          setErrorMsg(err.message || 'An error occurred during IPC.')
        }
      }
    }
    if (operationIdRef.current === opId) {
      setCurrentView('dashboard')
      operationIdRef.current = null
    }
  }

  const handleCancel = async () => {
    if (operationIdRef.current && window.migration) {
      const opIdToCancel = operationIdRef.current
      operationIdRef.current = null // eagerly clear to stop accepting events/results
      await window.migration.cancelOperation(opIdToCancel)
      handleReset()
    }
  }

  const handleReset = () => {
    operationIdRef.current = null
    setCurrentView('picker')
    setScanResults(null)
    setErrorMsg(null)
  }

  return (
    <div className="layout-container" aria-live="polite">
      <div className="main-content">
        {currentView === 'picker' && <ProjectPicker onStart={handleStartMigration} />}
        {currentView === 'loading' && <LoadingView progress={progress} message={progressMsg} onCancel={handleCancel} />}
        {currentView === 'dashboard' && <Dashboard results={scanResults} error={errorMsg} onReset={handleReset} />}
      </div>
    </div>
  )
}
