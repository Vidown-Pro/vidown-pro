import { toast } from 'sonner'
import i18n from '@/i18n'
import { errorMessage } from '@/lib/utils'

/** "Check for new videos" with its progress and result as one toast. */
export async function checkForNew(groupId: string): Promise<void> {
  const id = toast.loading(i18n.t('group.checking'))
  try {
    const { added } = await window.api.checkPlaylist(groupId)
    if (added) toast.success(i18n.t('group.added', { count: added }), { id })
    else toast.info(i18n.t('group.noNew'), { id })
  } catch (e) {
    toast.error(errorMessage(e), { id })
  }
}
