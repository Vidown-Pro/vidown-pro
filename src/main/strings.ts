import { formatBytes } from '@shared/format'
import type { JobError } from '@shared/types'

// The few strings the main process shows itself: quit dialog, tray, notifications.
type Summary = { active: number; queued: number; speed: number }

const tooltip =
  (downloading: (n: number) => string, queued: (n: number) => string) =>
  (s: Summary): string => {
    const parts = [
      s.active && `${downloading(s.active)} · ${formatBytes(s.speed)}/s`,
      s.queued && queued(s.queued)
    ].filter(Boolean)
    return parts.length ? `VIDown Pro — ${parts.join(' · ')}` : 'VIDown Pro'
  }

const arPlural = new Intl.PluralRules('ar')
/** Arabic counted noun "download(s)": تنزيل واحد / تنزيلين / 3 تنزيلات / 11 تنزيلًا / 100 تنزيل */
function arDownloads(n: number): string {
  switch (arPlural.select(n)) {
    case 'one':
      return 'تنزيل واحد'
    case 'two':
      return 'تنزيلين'
    case 'few':
      return `${n} تنزيلات`
    case 'many':
      return `${n} تنزيلًا`
    default:
      return `${n} تنزيل`
  }
}

const en = {
  quitTitle: (n: number) => `Quit and pause ${n} download${n === 1 ? '' : 's'}?`,
  quitDetail: 'You can resume next time you open the app.',
  powerTitle: {
    sleep: 'Downloads finished: going to sleep',
    shutdown: 'Downloads finished: shutting down'
  },
  powerDetail: 'This happens in 60 seconds.',
  powerNow: { sleep: 'Sleep now', shutdown: 'Shut down now' },
  quit: 'Quit',
  cancel: 'Cancel',
  trayShow: 'Show VIDown Pro',
  trayMini: 'Mini window',
  trayPauseAll: 'Pause all',
  trayResumeAll: 'Resume all',
  trayQuit: 'Quit',
  stillRunning: 'VIDown Pro is still running',
  stillRunningBody:
    'Downloads continue in the background. Use the tray icon to open or quit the app.',
  completed: 'Download complete',
  failed: 'Download failed',
  playlistCompleted: 'Playlist complete',
  playlistFailed: (n: number) => `${n} failed`,
  startFailed: 'The app could not start:',
  errors: {
    network: 'Network problem.',
    unavailable: 'This video is unavailable (private, removed, or restricted).',
    outdated: 'The site may have changed — update yt-dlp in Settings.',
    botcheck:
      "YouTube wants to confirm you're not a bot. Wait a while, or lower simultaneous downloads in Settings.",
    disk: 'Not enough disk space.',
    expired:
      'The link expired, needs a login, or the file was removed. Download it again from the browser.'
  } as Record<string, string>,
  tooltip: tooltip(
    (n) => `${n} downloading`,
    (n) => `${n} queued`
  )
}

const ar: typeof en = {
  quitTitle: (n) => `إنهاء التطبيق وإيقاف ${arDownloads(n)} مؤقتًا؟`,
  quitDetail: 'يمكنك الاستئناف في المرة القادمة التي تفتح فيها التطبيق.',
  powerTitle: {
    sleep: 'اكتملت التنزيلات: سيدخل الجهاز في السكون',
    shutdown: 'اكتملت التنزيلات: سيتم إيقاف التشغيل'
  },
  powerDetail: 'سيحدث ذلك خلال 60 ثانية.',
  powerNow: { sleep: 'السكون الآن', shutdown: 'إيقاف التشغيل الآن' },
  quit: 'إنهاء',
  cancel: 'إلغاء',
  trayShow: 'إظهار VIDown Pro',
  trayMini: 'النافذة المصغّرة',
  trayPauseAll: 'إيقاف الكل مؤقتًا',
  trayResumeAll: 'استئناف الكل',
  trayQuit: 'إنهاء',
  stillRunning: 'لا يزال VIDown Pro يعمل',
  stillRunningBody: 'تستمر التنزيلات في الخلفية. استخدم أيقونة علبة النظام لفتح التطبيق أو إنهائه.',
  completed: 'اكتمل التنزيل',
  failed: 'فشل التنزيل',
  playlistCompleted: 'اكتملت قائمة التشغيل',
  playlistFailed: (n) => `التنزيلات الفاشلة: ${n}`,
  startFailed: 'تعذّر تشغيل التطبيق:',
  errors: {
    network: 'مشكلة في الشبكة.',
    unavailable: 'هذا الفيديو غير متاح (خاص أو محذوف أو مقيّد).',
    outdated: 'ربما تغيّر الموقع — حدّث yt-dlp من الإعدادات.',
    botcheck:
      'يريد يوتيوب التأكد من أنك لست روبوتًا. انتظر قليلًا أو قلّل التنزيلات المتزامنة من الإعدادات.',
    disk: 'لا توجد مساحة كافية على القرص.',
    expired: 'انتهت صلاحية الرابط أو يتطلب تسجيل الدخول أو حُذف الملف. نزّله مرة أخرى من المتصفح.'
  },
  tooltip: tooltip(
    (n) => `${n} قيد التنزيل`,
    (n) => `${n} في الانتظار`
  )
}

export type Strings = typeof en & { error(e: JobError): string }

export function strings(lang: string): Strings {
  const s = lang === 'ar' ? ar : en
  return { ...s, error: (e) => s.errors[e.kind] ?? e.message }
}
