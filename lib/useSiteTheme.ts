import { useTheme } from 'next-themes'

// Canvas renderers and inline styles must follow the applied theme, including
// a provider override, rather than the visitor's saved preference alone.
export function useSiteTheme() {
  const { forcedTheme, resolvedTheme } = useTheme()
  return forcedTheme || resolvedTheme
}
