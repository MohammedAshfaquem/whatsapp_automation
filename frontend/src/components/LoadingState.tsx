import './loading-state.css';

interface LoadingStateProps {
  label: string;
  variant?: 'inline' | 'panel' | 'page' | 'table';
}

export function LoadingState({ label, variant = 'panel' }: LoadingStateProps) {
  return (
    <div className={`loading-state loading-state--${variant}`} role="status">
      {variant === 'table' ? (
        <>
          <span className="sr-only">{label}</span>
          <div className="loading-state-rows" aria-hidden="true">
            {[0, 1, 2].map(row => (
              <div className="loading-state-row" key={row}>
                <span className="loading-state-identity"><i /><i /></span>
                <i /><i /><i /><i />
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="loading-state-label">
          <span className="loading-state-spinner" aria-hidden="true" />
          <span>{label}</span>
        </div>
      )}
    </div>
  );
}
