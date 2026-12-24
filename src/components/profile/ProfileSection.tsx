import { useId, type ReactNode } from "react";

interface ProfileSectionProps {
  title: string;
  description?: string;
  children: ReactNode;
}

export function ProfileSection({ title, description, children }: ProfileSectionProps) {
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="clip-chamfer-md border border-border/60 bg-card/80 p-5 sm:p-6">
      <h2 id={titleId} className="text-lg font-serif font-bold uppercase tracking-wider">
        {title}
      </h2>
      {description && <p className="mt-1 text-sm font-mono text-muted-foreground">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}
