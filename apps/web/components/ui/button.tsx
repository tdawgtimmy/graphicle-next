import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-md border border-transparent bg-clip-padding text-xs/relaxed font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/80",
        outline:
          "border-border hover:bg-input/50 hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:bg-input/30",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        link: "text-primary underline-offset-4 hover:underline",
      },
      destructive: {
        true: "",
        false: "",
      },
      size: {
        default:
          "h-7 gap-1 px-2 text-xs/relaxed has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        xs: "h-5 gap-1 rounded-sm px-2 text-[0.625rem] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-2.5",
        sm: "h-6 gap-1 px-2 text-xs/relaxed has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        lg: "h-8 gap-1 px-2.5 text-xs/relaxed has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-4",
        icon: "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-xs": "size-5 rounded-sm [&_svg:not([class*='size-'])]:size-2.5",
        "icon-sm": "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-lg": "size-8 [&_svg:not([class*='size-'])]:size-4",
      },
    },
    compoundVariants: [
      {
        variant: "default",
        destructive: true,
        className:
          "bg-destructive text-white hover:bg-destructive focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:hover:bg-destructive/60 dark:focus-visible:ring-destructive/40",
      },
      // Secondary/Outline/Ghost + Destructive stay visually identical to
      // their non-destructive form at rest; the red only appears on
      // hover/active/focus
      // In dark the red is light, so fills are let down to 60% to carry white
      // text.
      {
        variant: "secondary",
        destructive: true,
        className:
          "hover:bg-destructive hover:text-white focus-visible:border-destructive/40 focus-visible:bg-destructive focus-visible:text-white focus-visible:ring-destructive/20 dark:hover:bg-destructive/60 dark:focus-visible:bg-destructive/60 dark:focus-visible:ring-destructive/40",
      },
      {
        variant: "outline",
        destructive: true,
        className:
          "hover:border-[color-mix(in_oklch,var(--destructive),white_15%)] hover:bg-destructive hover:text-white focus-visible:border-[color-mix(in_oklch,var(--destructive),white_15%)] focus-visible:bg-destructive focus-visible:text-white focus-visible:ring-destructive/20 dark:hover:bg-destructive/60 dark:focus-visible:bg-destructive/60 dark:focus-visible:ring-destructive/40",
      },
      {
        variant: "ghost",
        destructive: true,
        className:
          "hover:bg-destructive hover:text-white focus-visible:border-destructive/40 focus-visible:bg-destructive focus-visible:text-white focus-visible:ring-destructive/20 dark:hover:bg-destructive/60 dark:focus-visible:bg-destructive/60 dark:focus-visible:ring-destructive/40",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
      destructive: false,
    },
  }
);

function Button({
  className,
  variant = "default",
  size = "default",
  destructive = false,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, destructive, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
