"use client";

import { useId, useState } from "react";
import type { z } from "zod";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface TextPromptDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  title: string;
  description: string;
  label: string;
  invalidMessage: string;
  schema: z.ZodType<string>;
  maxLength: number;
  defaultValue: string;
  isPending: boolean;
  onSubmit: (value: string) => void;
  finalFocus?: React.ComponentProps<typeof DialogContent>["finalFocus"];
}

/** Asks for one line of text. */
export function TextPromptDialog({
  isOpen,
  onOpenChange,
  title,
  description,
  label,
  invalidMessage,
  schema,
  maxLength,
  defaultValue,
  isPending,
  onSubmit,
  finalFocus,
}: TextPromptDialogProps) {
  const t = useTranslations("common");
  const [isInvalid, setIsInvalid] = useState(false);
  const inputId = useId();
  const errorId = useId();

  const handleOpenChange = (open: boolean) => {
    setIsInvalid(false);
    onOpenChange(open);
  };

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = schema.safeParse(new FormData(event.currentTarget).get("text"));
    setIsInvalid(!parsed.success);
    if (parsed.success) onSubmit(parsed.data);
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent finalFocus={finalFocus} className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="contents">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <label htmlFor={inputId} className="font-medium">
              {label}
            </label>
            <Input
              id={inputId}
              name="text"
              defaultValue={defaultValue}
              maxLength={maxLength}
              autoComplete="off"
              aria-invalid={isInvalid}
              aria-describedby={isInvalid ? errorId : undefined}
              className="h-11 border-muted-foreground"
            />
            {isInvalid && (
              <p id={errorId} role="alert" className="text-sm font-medium">
                {invalidMessage}
              </p>
            )}
          </div>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" className="min-h-11 px-4" />}>
              {t("cancel")}
            </DialogClose>
            <Button type="submit" className="min-h-11 px-4" disabled={isPending}>
              {t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
