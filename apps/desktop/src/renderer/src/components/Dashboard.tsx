import { useState } from 'react'
import { ArrowLeft, CheckCircle2, AlertTriangle, XCircle, Copy, Check, FileCode2 } from 'lucide-react'
import type { ProjectReport } from '@react-native-migration/contracts'

export function Dashboard({ results, error, onReset }: { results: ProjectReport | null, error: string | null, onReset: () => void }) {
  const [copied, setCopied] = useState(false)
  const [convertError, setConvertError] = useState<string | null>(null)

  const handleCopyLogs = async () => {
    if (!results || !results.logs) return
    const text = results.logs.join('\n')
    try {
      if (window.migration && window.migration.copyText) {
        const res = await window.migration.copyText(text)
        if (res.success) {
          setCopied(true)
          setTimeout(() => setCopied(false), 2000)
        } else {
          console.error(res.error)
        }
      }
    } catch (err) {
      console.error('Failed to copy text', err)
    }
  }

  const handleConvert = async () => {
    try {
      if (window.migration && window.migration.convertProject) {
        const res = await window.migration.convertProject()
        if (!res.success) {
          setConvertError(res.error || 'Conversion failed')
        }
      }
    } catch (err: any) {
      setConvertError(err.message)
    }
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'migrated': return <CheckCircle2 size={18} className="text-success" aria-label="Migrated" />
      case 'error': return <XCircle size={18} className="text-error" aria-label="Error" />
      default: return <AlertTriangle size={18} className="text-warning" aria-label="Warning" />
    }
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center" style={{ height: '100%' }}>
        <div className="card text-center" style={{ width: '100%', maxWidth: '480px' }}>
          <div style={{ padding: '16px', backgroundColor: 'rgba(255, 69, 58, 0.1)', borderRadius: '50%', marginBottom: '16px', display: 'inline-block' }}>
            <XCircle size={32} className="text-error" aria-hidden="true" />
          </div>
          <h2 className="text-error">Migration Failed</h2>
          <p>{error}</p>
          <div className="mt-4 flex justify-center" style={{ marginTop: '24px' }}>
            <button className="btn-secondary" onClick={onReset}>
              <ArrowLeft size={16} aria-hidden="true" /> Try Another Project
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!results) {
    return (
      <div className="flex flex-col items-center justify-center" style={{ height: '100%' }}>
         <p>No results available.</p>
         <button className="btn-secondary mt-4" onClick={onReset}>Go Back</button>
      </div>
    )
  }

  const files = results.files || []
  const logs = results.logs || []
  const score = results.score ?? 0

  return (
    <div className="flex flex-col" style={{ height: '100%' }}>
      <div className="flex items-center gap-4 mb-4" style={{ paddingBottom: '16px', borderBottom: '1px solid var(--border-color)', justifyContent: 'space-between' }}>
        <div className="flex items-center gap-4">
          <button className="btn-secondary" onClick={onReset} aria-label="Go back to project picker">
            <ArrowLeft size={16} aria-hidden="true" /> Back
          </button>
          <h1 style={{ margin: 0 }}>Scan Results Dashboard</h1>
        </div>
        <div className="flex items-center gap-2">
          <button 
            className="btn-secondary" 
            onClick={handleCopyLogs}
            aria-live="polite"
          >
            {copied ? <Check size={16} className="text-success" /> : <Copy size={16} />} 
            <span style={{ marginLeft: '4px' }}>{copied ? 'Copied!' : 'Copy Logs'}</span>
          </button>
          <button className="btn-primary" onClick={handleConvert} disabled={true} title="Converter not yet available">
            <FileCode2 size={16} /> Convert Project
          </button>
        </div>
      </div>
      
      {convertError && (
        <div style={{ backgroundColor: 'rgba(255,159,10,0.1)', color: 'var(--status-warning)', padding: '12px', borderRadius: '8px', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={18} /> {convertError}
        </div>
      )}

      <div className="stat-grid">
        <div className="card stat-card" tabIndex={0}>
          <div className="stat-label">Readiness Score</div>
          <div className="stat-value">{score}%</div>
        </div>
        <div className="card stat-card" tabIndex={0}>
          <div className="stat-label">Total Files</div>
          <div className="stat-value">{results.files?.length || 0}</div>
        </div>
        <div className="card stat-card" tabIndex={0}>
          <div className="stat-label">Errors</div>
          <div className="stat-value text-error">
            {results.files?.filter((f) => f.status === 'error').length || 0}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '24px', flex: 1, overflow: 'hidden' }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <h3>File Status</h3>
          <div className="table-container" style={{ flex: 1, overflowY: 'auto' }} tabIndex={0}>
            {(!results.files || results.files.length === 0) ? (
               <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-secondary)' }}>No files scanned.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>File Name</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(results.files || []).map((file, i) => (
                    <tr key={i}>
                      <td>{file.name}</td>
                      <td>
                        <div className="flex items-center gap-2">
                          {getStatusIcon(file.status)}
                          <span style={{ textTransform: 'capitalize' }}>{file.status}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <h3>Build Console</h3>
          <div className="console-window" style={{ flex: 1, marginTop: 0 }} tabIndex={0}>
            {(!results.logs || results.logs.length === 0) ? (
               <div style={{ color: 'var(--text-secondary)' }}>No logs available.</div>
            ) : (
              logs.map((log, i) => (
                <div key={i} className="console-line" style={{ color: log.includes('WARN') || log.includes('error') ? 'var(--status-warning)' : 'inherit' }}>
                  {log}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
