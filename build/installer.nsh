; Shirah: silently install the fonts the song slides use, for all users.
; Fonts already present are left alone. Fonts are kept on uninstall because
; other programs (and existing PPTs) may use them.

!include WinMessages.nsh

!macro shirahFont FILE NAME
  IfFileExists "$FONTS\${FILE}" +3 0
    CopyFiles /SILENT "$INSTDIR\resources\fonts\${FILE}" "$FONTS\${FILE}"
    System::Call 'gdi32::AddFontResource(t "$FONTS\${FILE}") i .R9'
  WriteRegStr HKLM "SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts" "${NAME} (TrueType)" "${FILE}"
!macroend

!macro customInstall
  SetRegView 64
  !insertmacro shirahFont "TAM-049.TTF" "Tamil-049"
  !insertmacro shirahFont "bapc___.TTF" "Bamini Plain"
  !insertmacro shirahFont "Tamil Bible.ttf" "Tamil Bible"
  SetRegView lastused
  SendMessage ${HWND_BROADCAST} ${WM_FONTCHANGE} 0 0 /TIMEOUT=3000
!macroend

; Remove the "start when I sign in" entry of the user who uninstalls (the app
; writes it per user under HKCU). Skipped on upgrades so the setting survives.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Shirah"
  ${endIf}
!macroend
