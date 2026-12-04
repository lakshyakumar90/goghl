import { ApiError } from '../api/inbox';

export function Feedback({ children }: { children: React.ReactNode }) {
  return <p className="feedback" role="status">{children}</p>;
}

export function RequestError({ error, retry }: { error: unknown; retry: () => void }) {
  if (error instanceof ApiError && error.status === 401) {
    return <p className="notice" role="alert">Your session expired. <a href="/auth/login">Sign in again</a></p>;
  }
  return <div className="notice" role="alert">
    Could not load this view. <button type="button" className="text-button" onClick={retry}>Try again</button>
  </div>;
}
