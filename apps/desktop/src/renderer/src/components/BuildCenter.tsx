import type { ProjectReport } from '@react-native-migration/contracts';

interface BuildCenterProps {
  progress: number;
  message: string;
  onCancel: () => void;
  onRetry: () => void;
  results: ProjectReport | null;
  error: string | null;
  isCancelled: boolean;
}

export function BuildCenter({ progress, message, onCancel, onRetry, results, error, isCancelled }: BuildCenterProps) {
  const stages = [
    'Environment Check',
    'Emulator Selection',
    'Conversion',
    'Gradle Build',
    'APK Installation',
    'Application Launch'
  ];

  const currentStageIndex = Math.min(
    Math.floor((progress / 100) * stages.length),
    stages.length - 1
  );

  return (
    <div className="build-center" aria-live="polite">
      <h2>Build Center</h2>
      <div className="stages-container">
        {stages.map((stage, index) => {
          let status = 'pending';
          if (index < currentStageIndex) status = 'completed';
          if (index === currentStageIndex && !error && !isCancelled && !results) status = 'running';
          if (index === currentStageIndex && error) status = 'error';
          if (index === currentStageIndex && isCancelled) status = 'cancelled';
          if (results && index === stages.length - 1) status = 'completed';

          return (
            <div key={stage} className={`stage-item status-${status}`} style={styles.stageItem}>
              <div className="stage-indicator" style={{
                ...styles.indicator,
                backgroundColor: status === 'completed' ? '#4CAF50' :
                                status === 'running' ? '#2196F3' :
                                status === 'error' ? '#f44336' :
                                status === 'cancelled' ? '#9e9e9e' : '#e0e0e0'
              }}></div>
              <span className="stage-name">{stage}</span>
              <span className="stage-status" aria-label={`Status: ${status}`}>{status}</span>
            </div>
          );
        })}
      </div>

      <div className="logs-container" style={styles.logs}>
        <h3>Logs (Truncated)</h3>
        <div className="log-messages" style={styles.logMessages}>
           {message && <div>{message}</div>}
           {error && <div style={{color: 'red'}}>Error: {error}</div>}
           {isCancelled && <div style={{color: 'gray'}}>Operation cancelled.</div>}
        </div>
      </div>

      <div className="controls">
        {!results && !error && !isCancelled && (
          <button onClick={onCancel} style={styles.button}>Cancel Pipeline</button>
        )}
        {(error || isCancelled) && (
          <button onClick={onRetry} style={styles.button}>Retry Pipeline</button>
        )}
      </div>
    </div>
  );
}

const styles = {
  stageItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    marginBottom: '8px',
    padding: '8px',
    background: 'rgba(255,255,255,0.05)',
    borderRadius: '4px'
  },
  indicator: {
    width: '12px',
    height: '12px',
    borderRadius: '50%',
  },
  logs: {
    marginTop: '20px',
    padding: '12px',
    background: '#1e1e1e',
    color: '#fff',
    borderRadius: '8px',
    maxHeight: '150px',
    overflowY: 'auto' as const
  },
  logMessages: {
    fontFamily: 'monospace',
    fontSize: '0.9em'
  },
  button: {
    marginTop: '16px',
    padding: '8px 16px',
    cursor: 'pointer'
  }
};
