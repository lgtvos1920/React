import { useState, useEffect } from 'react'
import { FolderUp, Play, AlertCircle } from 'lucide-react'

export function ProjectPicker({ onStart }: { onStart: (id: string, simulateFailure: boolean) => void }) {
  const [projects, setProjects] = useState<{ id: string; name: string; path: string }[]>([])
  const [selected, setSelected] = useState<string>('')
  const [simulateFailure, setSimulateFailure] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (window.migration) {
      window.migration.selectProject().then(result => {
        if (result.success && result.data) {
          setProjects(result.data)
        } else {
          setErrorMsg(result.error || 'Failed to load projects')
        }
      }).catch(err => setErrorMsg(err.message))
    }
  }, [])

  return (
    <div className="flex flex-col items-center justify-center" style={{ height: '100%' }}>
      <div className="card" style={{ width: '100%', maxWidth: '480px' }}>
        <div className="flex flex-col items-center text-center mb-4">
          <div style={{ padding: '16px', backgroundColor: 'var(--bg-base)', borderRadius: '50%', marginBottom: '16px' }}>
             <FolderUp size={32} style={{ color: 'var(--accent-blue)' }} aria-hidden="true" />
          </div>
          <h2>Select Project to Migrate</h2>
          <p>Choose an existing legacy codebase to scan and prepare for migration.</p>
        </div>
        
        {errorMsg && <div className="text-error mb-4 text-center">{errorMsg}</div>}
        
        <div className="input-group">
          <label className="input-label" htmlFor="project-select">Available Projects</label>
          <select 
            id="project-select"
            className="select-control" 
            value={selected} 
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="" disabled>Select a project...</option>
            {projects.map(p => (
              <option key={p.id} value={p.id}>{p.name} - {p.path}</option>
            ))}
          </select>
        </div>

        <div className="input-group" style={{ flexDirection: 'row', alignItems: 'center', marginTop: '16px', gap: '8px' }}>
          <input 
            type="checkbox" 
            id="simulate-failure" 
            checked={simulateFailure}
            onChange={(e) => setSimulateFailure(e.target.checked)}
            style={{ width: '16px', height: '16px', accentColor: 'var(--accent-blue)' }}
          />
          <label htmlFor="simulate-failure" className="input-label" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
            <AlertCircle size={14} /> Simulate failure
          </label>
        </div>

        <div className="mt-4 flex justify-center" style={{ marginTop: '24px' }}>
          <button 
            className="btn-primary" 
            disabled={!selected}
            onClick={() => onStart(selected, simulateFailure)}
            style={{ width: '100%' }}
          >
            <Play size={16} aria-hidden="true" /> Start Migration Scan
          </button>
        </div>
      </div>
    </div>
  )
}
