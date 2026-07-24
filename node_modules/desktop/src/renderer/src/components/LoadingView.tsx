import { Loader2, XCircle } from 'lucide-react'

export function LoadingView({ progress, message, onCancel }: { progress: number, message: string, onCancel: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center" style={{ height: '100%' }}>
      <div className="card text-center" style={{ width: '100%', maxWidth: '480px' }}>
        <div style={{ marginBottom: '24px' }}>
          <Loader2 size={48} className="spinner" style={{ margin: '0 auto', color: 'var(--accent-blue)' }} aria-label="Loading" />
        </div>
        <h2>Analyzing Project</h2>
        <p style={{ minHeight: '24px', color: 'var(--text-secondary)' }}>{message}</p>
        
        <div style={{ width: '100%', height: '8px', backgroundColor: 'var(--bg-base)', borderRadius: '4px', overflow: 'hidden', margin: '16px 0' }}>
          <div 
            style={{ 
              height: '100%', 
              backgroundColor: 'var(--accent-blue)', 
              width: `${progress}%`,
              transition: 'width 0.3s ease-out'
            }} 
            role="progressbar" 
            aria-valuenow={progress} 
            aria-valuemin={0} 
            aria-valuemax={100}
          />
        </div>
        
        <div className="mt-4 flex justify-center">
          <button className="btn-secondary" onClick={onCancel} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <XCircle size={16} /> Cancel Operation
          </button>
        </div>
      </div>
    </div>
  )
}
