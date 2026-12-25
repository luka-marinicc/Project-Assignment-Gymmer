import { AlertCircle } from "lucide-react";

export default function FormError({ message }) {
  if (!message) return null;

  return (
    <div role="alert" className="mb-6 bg-danger/10 border border-danger/30 text-danger-on-dark p-3 rounded-lg text-sm flex items-center gap-3">
      <AlertCircle className="h-4 w-4 flex-shrink-0" />
      <span>{message}</span>
    </div>
  );
}
