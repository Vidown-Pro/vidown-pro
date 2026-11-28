import { execFile } from 'node:child_process'
import type { PowerAction } from '@shared/types'

const powershell = (command: string): Promise<string> =>
  new Promise((resolve, reject) =>
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', command],
      { windowsHide: true, timeout: 20_000 },
      (e, stdout) => (e ? reject(e) : resolve(String(stdout)))
    )
  )

// Windows' own view of the connection: a network marked "metered" (a phone hotspot, say) costs per byte
const COST =
  '$null=[Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime];' +
  '$p=[Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile();' +
  "if($p){$c=$p.GetConnectionCost();'{0} {1} {2}' -f $c.NetworkCostType,$c.Roaming,$c.OverDataLimit}"

/** Reads the line the command above prints: "Unrestricted False False". */
export function isMeteredCost(line: string): boolean {
  const [type = '', roaming = '', over = ''] = line.trim().split(/\s+/)
  return type === 'Fixed' || type === 'Variable' || roaming === 'True' || over === 'True'
}

/** false when Windows can't say. */
export const isMetered = (): Promise<boolean> => powershell(COST).then(isMeteredCost, () => false)

/** Puts the PC to sleep or turns it off. */
export async function runPowerAction(action: Exclude<PowerAction, 'none'>): Promise<void> {
  if (action === 'sleep')
    await powershell(
      "Add-Type -AssemblyName System.Windows.Forms;[void][System.Windows.Forms.Application]::SetSuspendState('Suspend',$false,$false)"
    )
  else
    await new Promise<void>((resolve, reject) =>
      execFile('shutdown.exe', ['/s', '/t', '0'], { windowsHide: true }, (e) =>
        e ? reject(e) : resolve()
      )
    )
}
