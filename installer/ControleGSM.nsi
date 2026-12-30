; Controle GSM — مثبّت Windows (NSIS 3، تثبيت للمستخدم الحالي دون صلاحيات مسؤول)
; يُبنى عبر scripts\build-installer.ps1 (يمرّر STAGE_DIR و OUT_FILE و APP_VERSION).

Unicode true
ManifestDPIAware true
ManifestSupportedOS all

!ifndef APP_VERSION
  !define APP_VERSION "1.0.0"
!endif
!ifndef STAGE_DIR
  !error "STAGE_DIR is required"
!endif
!ifndef OUT_FILE
  !error "OUT_FILE is required"
!endif

!define APP_NAME "Controle GSM"
!define APP_KEY "ControleGSM"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_KEY}"

Name "${APP_NAME}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\ControleGSM"
InstallDirRegKey HKCU "Software\${APP_KEY}" "InstallDir"
RequestExecutionLevel user
ShowInstDetails show
ShowUnInstDetails show
SetCompressor /SOLID lzma
SetCompressorDictSize 32
BrandingText "${APP_NAME} ${APP_VERSION}"

VIProductVersion "${APP_VERSION}.0"
VIAddVersionKey /LANG=1033 "ProductName" "${APP_NAME}"
VIAddVersionKey /LANG=1033 "ProductVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=1033 "FileVersion" "${APP_VERSION}.0"
VIAddVersionKey /LANG=1033 "FileDescription" "Controle GSM - local Wi-Fi platform: phone camera, photo gallery, document scanner"
VIAddVersionKey /LANG=1033 "CompanyName" "Controle GSM"
VIAddVersionKey /LANG=1033 "LegalCopyright" "Copyright (c) 2026 Controle GSM"
VIAddVersionKey /LANG=1033 "OriginalFilename" "ControleGSM-Setup-${APP_VERSION}.exe"

!include "MUI2.nsh"
!include "FileFunc.nsh"

!define MUI_ICON "${__FILEDIR__}\icon.ico"
!define MUI_UNICON "${__FILEDIR__}\icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_NOAUTOCLOSE
!define MUI_UNFINISHPAGE_NOAUTOCLOSE

; ---------- نصوص الواجهة (عربية) ----------
!define MUI_WELCOMEPAGE_TITLE "مرحبًا بك في تثبيت ${APP_NAME}"
!define MUI_WELCOMEPAGE_TEXT "سيتم تثبيت ${APP_NAME} على هذا الحاسوب.$\r$\n$\r$\nمنصة محلية عبر الواي فاي: كاميرا الهاتف وميكروفونه على الحاسوب، معرض للصور، وماسح ضوئي للمستندات مع تصدير PDF.$\r$\n$\r$\nلا حاجة إلى تثبيت Node.js: النسخة المحمولة منه مضمّنة داخل المثبّت.$\r$\n$\r$\nالتثبيت لهذا المستخدم فقط ولا يحتاج إلى صلاحيات المسؤول. اضغط «التالي» للمتابعة."

!define MUI_DIRECTORYPAGE_TEXT_TOP "اختر المجلد الذي ستُثبَّت فيه ${APP_NAME}.$\r$\n$\r$\nلا تحتاج إلى صلاحيات المسؤول."

!define MUI_FINISHPAGE_TITLE "تم تثبيت ${APP_NAME}"
!define MUI_FINISHPAGE_TEXT "تم تثبيت المنصة بنجاح.$\r$\n$\r$\nعند التشغيل من اختصار سطح المكتب أو قائمة ابدأ سيُفتح المتصفح تلقائيًا على http://localhost:3000.$\r$\n$\r$\nأول مرة: اسمح لـ Node.js بعبور جدار الحماية على الشبكات الخاصة، أو شغّل «السماح بجدار الحماية (كمسؤول)» من قائمة ابدأ، ثم امسح رمز QR من الهاتف."
!define MUI_FINISHPAGE_RUN "$INSTDIR\start.bat"
!define MUI_FINISHPAGE_RUN_TEXT "تشغيل ${APP_NAME} الآن"
!define MUI_FINISHPAGE_LINK "دليل الاستعمال على GitHub"
!define MUI_FINISHPAGE_LINK_LOCATION "https://github.com/Ahbibi-root/ControleGSM"

!define MUI_UNCONFIRMPAGE_TEXT_TOP "سيتم إزالة ${APP_NAME} من هذا الحاسوب.$\r$\n$\r$\nسيُحذف أيضًا مجلد البيانات: الصور والصفحات الممسوحة والإعدادات والشهادة المحفوظة داخل مجلد التثبيت.$\r$\n$\r$\nاضغط «إلغاء التثبيت» للمتابعة."

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH

!insertmacro MUI_LANGUAGE "Arabic"

; ---------- التثبيت ----------
Section "تثبيت ${APP_NAME}" SecMain
  SectionIn RO
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  SetOverwrite on
  File /r "${STAGE_DIR}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\start.bat" "" "$INSTDIR\icon.ico" 0
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\السماح بجدار الحماية (كمسؤول).lnk" "$INSTDIR\firewall.bat" "" "$INSTDIR\icon.ico" 0
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\إلغاء التثبيت.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\icon.ico" 0
  CreateShortcut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\start.bat" "" "$INSTDIR\icon.ico" 0

  WriteRegStr HKCU "Software\${APP_KEY}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "${APP_NAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" $0
SectionEnd

; ---------- الإزالة ----------
Function un.onInit
  SetShellVarContext current
FunctionEnd

Section "Uninstall"
  ; إيقاف أي خادم يعمل من داخل مجلد التثبيت قبل حذف الملفات.
  nsExec::ExecToLog 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\scripts\stop-server.ps1" "$INSTDIR"'
  Pop $0

  Delete "$DESKTOP\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\السماح بجدار الحماية (كمسؤول).lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\إلغاء التثبيت.lnk"
  RMDir "$SMPROGRAMS\${APP_NAME}"

  DeleteRegKey HKCU "${UNINST_KEY}"
  DeleteRegKey HKCU "Software\${APP_KEY}"

  ; حذف كامل مجلد التثبيت (بما فيه data: الصور والمسحات والإعدادات والشهادة).
  RMDir /r "$INSTDIR"
SectionEnd
