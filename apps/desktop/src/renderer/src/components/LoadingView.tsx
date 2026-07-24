import { Loader2 } from 'lucide-react'

export function LoadingView() {
  return (
    <div className="flex flex-col items-center justify-center" style={{ height: '100%' }}>
      <div className="card text-center" style={{ width: '100%', maxWidth: '400px' }}>
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <Loader2 size={48} style={{ animation: 'spin 2s linear infinite', color: 'var(--accent-blue)', marginBottom: '16px' }} />
        </div>
        <h2>Analyzing Codebase...</h2>
        <p>The migration engine is scanning files, identifying dependencies, and evaluating migration readiness.</p>
      </div>
    </div>
  )
}
