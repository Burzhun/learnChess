import {
  cloneElement,
  isValidElement,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from './utils';
import { Icon, type IconName } from './icon';

const buttonVariants = cva(
  'app-button inline-flex min-h-11 items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        outline: 'border border-slate-600 hover:bg-slate-700',
        default: 'bg-lime-200 text-slate-950 hover:bg-lime-300',
      },
      size: { default: 'px-4 py-2', sm: 'px-3 py-2' },
    },
    defaultVariants: { variant: 'outline', size: 'default' },
  },
);
export function Button({
  className,
  variant,
  size,
  asChild = false,
  icon,
  children,
  ...props
}: ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    icon?: IconName;
  }) {
  const Component = asChild ? Slot : 'button';
  const content =
    asChild && icon && isValidElement(children) ? (
      cloneElement(
        children as ReactElement<{ children?: ReactNode }>,
        {},
        <>
          <Icon name={icon} />
          {(children.props as { children?: ReactNode }).children}
        </>,
      )
    ) : (
      <>
        {icon && <Icon name={icon} />}
        {children}
      </>
    );
  return (
    <Component
      data-slot="button"
      data-variant={variant ?? 'outline'}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    >
      {asChild && !icon ? children : content}
    </Component>
  );
}
