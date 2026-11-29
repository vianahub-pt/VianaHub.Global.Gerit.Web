"use client";

import * as React from "react";
import { cn } from "@/shared/ui/utils";
import { fieldControlClasses } from "@/shared/ui/input";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => (
    <textarea
      className={cn(
        "block min-h-24 py-3 resize-y",
        fieldControlClasses,
        className,
      )}
      ref={ref}
      {...props}
    />
  ),
);
Textarea.displayName = "Textarea";

export { Textarea };