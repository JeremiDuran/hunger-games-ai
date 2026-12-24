import { AlertCircle, CheckCircle2 } from "lucide-react";

export interface FormStatus {
  type: "error" | "success";
  text: string;
}

/** The result of a form. The live regions stay on the page, so that screen readers announce each new text. */
export function FormMessage({ status }: { status: FormStatus | null }) {
  const isError = status?.type === "error";

  return (
    <>
      <div role="alert">
        {status && isError && (
          <p className="p-3 clip-chamfer-xs bg-red-950/60 border border-red-500/60 text-red-200 text-xs font-mono flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" aria-hidden="true" />
            <span>{status.text}</span>
          </p>
        )}
      </div>
      <div role="status">
        {status && !isError && (
          <p className="p-3 clip-chamfer-xs bg-green-950/60 border border-green-500/60 text-green-200 text-xs font-mono flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-green-400 mt-0.5" aria-hidden="true" />
            <span>{status.text}</span>
          </p>
        )}
      </div>
    </>
  );
}
