import { AlertCircle } from "lucide-react";

export function FieldError({ message }: { message: string }) {
  return message ? (
    <div className="inline-error" role="alert">
      <AlertCircle size={16} />
      {message}
    </div>
  ) : null;
}
