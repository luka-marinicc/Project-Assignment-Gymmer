export default function LoadError({ title, message, onRetry }) {
  return (
    <div role="alert" className="h-full min-h-[220px] flex flex-col items-center justify-center rounded-xl border border-danger/30 bg-danger-soft p-6 text-center">
      <p className="text-sm font-semibold text-text">{title}</p>
      <p className="mt-1 text-sm text-danger-text">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium text-text hover:bg-background transition-colors cursor-pointer"
      >
        Try again
      </button>
    </div>
  );
}
