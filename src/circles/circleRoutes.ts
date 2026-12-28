export const CIRCLES_HOME_PATH = '/circles'

export function circleDetailPath(vault: string): string {
  return `${CIRCLES_HOME_PATH}/${vault}`
}

export function isCirclePath(pathname: string): boolean {
  return pathname === CIRCLES_HOME_PATH || pathname.startsWith(`${CIRCLES_HOME_PATH}/`)
}
