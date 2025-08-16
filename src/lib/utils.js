// This helper function concatenates class names for Tailwind CSS,
// filtering out any falsy values (like null, undefined, false).
export function cn(...classNames) {
  return classNames.filter(Boolean).join(' ');
}
