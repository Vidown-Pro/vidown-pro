import type { Job } from './types'

/**
 * Whether "Delete" takes this download's file too: only a finished file that this download made.
 * One that was already there before it, or an unfinished job's path (possibly another's file), stays.
 */
export function ownsFile(j: Job): boolean {
  return j.status === 'completed' && !!j.filePath && !j.alreadyExisted && !j.fileMissing
}
