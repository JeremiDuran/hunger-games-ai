import type { ComponentProps, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface AuthFieldProps extends Omit<ComponentProps<"input">, "id"> {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Shown below the input and read out with it. */
  hint?: string;
  /** A control at the end of the input, such as the button that shows a password. */
  action?: ReactNode;
}

export function AuthField({ id, label, icon: Icon, hint, action, className, ...props }: AuthFieldProps) {
  const describedBy = [props["aria-describedby"], hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-mono font-bold text-muted-foreground uppercase tracking-wider mb-1.5"
      >
        {label}
      </label>
      <div className="relative">
        <Icon
          className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 pointer-events-none text-muted-foreground"
          aria-hidden="true"
        />
        <input
          id={id}
          {...props}
          aria-describedby={describedBy}
          className={cn(
            "w-full min-h-11 pl-9 py-2.5 clip-chamfer-xs bg-background/80 border border-border focus:border-primary focus:outline-none text-foreground font-mono text-base sm:text-sm placeholder:text-muted-foreground/50 transition-colors",
            action ? "pr-12" : "pr-3",
            className
          )}
        />
        {action}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-xs font-mono text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
