; Uninstall: remove the per-user registry entries that let Chrome and Edge start VIDown Pro's
; browser helper (the app writes them on every start; see src/main/capture/register.ts).
!macro customUnInstall
  DeleteRegKey HKCU "Software\Google\Chrome\NativeMessagingHosts\com.vidownpro.app"
  DeleteRegKey HKCU "Software\Microsoft\Edge\NativeMessagingHosts\com.vidownpro.app"
!macroend
