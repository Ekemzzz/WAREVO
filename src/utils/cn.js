/**
 * Tiny className combiner — keeps JSX readable by filtering falsy values.
 * Can be swapped for `clsx` + `tailwind-merge` if class conflicts grow.
 */
export function cn(...classes) {
  return classes.filter(Boolean).join(' ')
}
