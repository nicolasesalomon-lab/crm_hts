export const APP_THEMES = ['light', 'dark', 'cyberpunk'] as const

export type AppTheme = (typeof APP_THEMES)[number]
