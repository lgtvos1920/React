import { useState } from 'react'
import { ProjectPicker } from './components/ProjectPicker'
import { LoadingView } from './components/LoadingView'
import { Dashboard } from './components/Dashboard'
import type { ProjectReport } from '@migration-project/contracts'

type ViewState = 'picker' | 'loading' | 'dashboard'

function App(): JSX.Element {
  const [currentView, setCurrentView] = useState<ViewState>('picker')
  const [scanResults, setScanResults] = useState<ProjectReport | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleStartMigration = async (projectId: string, simulateFailure: boolean) => {
    setCurrentView('loading')
    setErrorMsg(null)
    setScanResults(null)
    
    if (window.migration) {
      try {
        const result = await window.migration.runMigration(projectId, simulateFailure)
        if (!result.success) {
          setErrorMsg(result.error || 'Unknown error occurred.')
          setCurrentView('dashboard')
          return
        }
        const results = await window.migration.getScanResults()
        setScanResults(results)
      } catch (err: any) {
        setErrorMsg(err.message || 'An error occurred during IPC.')
      }
    }
    setCurrentView('dashboard')
  }

  const handleReset = () => {
    setCurrentView('picker')
    setScanResults(null)
    setErrorMsg(null)
  }

  return (
    <div className="layout-container" aria-live="polite">
      <div className="main-content">
        {currentView === 'picker' && <ProjectPicker onStart={handleStartMigration} />}
        {currentView === 'loading' && <LoadingView />}
        {currentView === 'dashboard' && <Dashboard results={scanResults} error={errorMsg} onReset={handleReset} />}
      </div>
    </div>
  )
}

export default App
