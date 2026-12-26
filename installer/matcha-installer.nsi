; Matcha Windows 安装包（NSIS 3 / Modern UI 2）
; 约定沿用主流开源桌面应用（VS Code 用户版、Clash Verge Rev、Tauri NSIS 等）的做法：
;   - 按用户安装，无需管理员权限：%LOCALAPPDATA%\Programs\Matcha
;   - 已安装旧版本时自动沿用原目录并覆盖升级；用户数据（%LOCALAPPDATA%\com.matcha.launcher）不受影响
;   - 开始菜单 + 桌面快捷方式、开机自启（与程序内「开机启动」开关共用同一注册表项，启动时静默驻留托盘）
;   - 写入「应用和功能」卸载信息，卸载时可选择保留或清除本地数据
;
; 用法：makensis /DSTAGE=<便携发布目录> /DVERSION=1.0.3 /DOUTFILE=<输出 exe> matcha-installer.nsi

Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64

!ifndef STAGE
  !error "请通过 /DSTAGE=<便携发布目录> 指定待打包目录"
!endif
!ifndef VERSION
  !define VERSION "1.0.4"
!endif
!ifndef OUTFILE
  !define OUTFILE "Matcha_${VERSION}_x64-setup.exe"
!endif

!define APP_NAME      "Matcha"
!define APP_DISPLAY   "Matcha 社区版"
!define APP_EXE       "Matcha.exe"
!define APP_ID        "com.matcha.launcher"
!define PUBLISHER     "MatchaMods"
!define HOMEPAGE      "https://matchamods.com"
!define UNINST_KEY    "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}"
!define RUN_KEY       "Software\Microsoft\Windows\CurrentVersion\Run"
!define APPROVED_KEY  "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"

Name "${APP_DISPLAY}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${APP_NAME}"
InstallDirRegKey HKCU "${UNINST_KEY}" "InstallLocation"
BrandingText "${APP_DISPLAY} ${VERSION} · matchamods.com"

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=2052 "ProductName"     "${APP_DISPLAY}"
VIAddVersionKey /LANG=2052 "CompanyName"     "${PUBLISHER}"
VIAddVersionKey /LANG=2052 "FileDescription" "${APP_NAME} 安装程序"
VIAddVersionKey /LANG=2052 "FileVersion"     "${VERSION}"
VIAddVersionKey /LANG=2052 "ProductVersion"  "${VERSION}"
VIAddVersionKey /LANG=2052 "LegalCopyright"  "Copyright (c) 2026 ${PUBLISHER}"

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"

!define MUI_ICON   "..\src-tauri\icons\icon.ico"
!define MUI_UNICON "..\src-tauri\icons\icon.ico"
!define MUI_ABORTWARNING
!define MUI_COMPONENTSPAGE_SMALLDESC

!define MUI_WELCOMEPAGE_TITLE "欢迎安装 ${APP_DISPLAY} ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "求生之路 2 地图社区与 Mod 启动器。$\r$\n$\r$\n无需管理员权限，默认安装到当前用户目录。若已安装旧版本，将自动覆盖升级，您的设置、方案与下载记录都会保留。$\r$\n$\r$\n点击「下一步」继续。"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "立即启动 ${APP_DISPLAY}"
!define MUI_FINISHPAGE_LINK "访问 matchamods.com"
!define MUI_FINISHPAGE_LINK_LOCATION "${HOMEPAGE}"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"

; 结束安装目录内正在运行的 Matcha 及其 Node 后台进程，避免文件占用
!macro KillInstalledProcesses
  DetailPrint "正在关闭运行中的 ${APP_NAME}…"
  nsExec::ExecToLog `powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-Process | Where-Object { $$_.Path -and $$_.Path.StartsWith('$INSTDIR\', [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force -ErrorAction SilentlyContinue"`
  Pop $0
  Sleep 800
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "${APP_NAME} 仅支持 64 位 Windows。"
    Abort
  ${EndIf}
  SetRegView 64
  ; 覆盖升级：沿用旧版本安装目录
  ReadRegStr $0 HKCU "${UNINST_KEY}" "InstallLocation"
  ${If} $0 != ""
  ${AndIf} ${FileExists} "$0\${APP_EXE}"
    StrCpy $INSTDIR $0
  ${EndIf}
FunctionEnd

Section "${APP_NAME} 主程序（必需）" SecMain
  SectionIn RO
  SetShellVarContext current

  ${If} ${FileExists} "$INSTDIR\${APP_EXE}"
    !insertmacro KillInstalledProcesses
    DetailPrint "检测到旧版本，正在清理旧程序文件（不影响用户数据）…"
    RMDir /r "$INSTDIR\backend"
    RMDir /r "$INSTDIR\native"
    RMDir /r "$INSTDIR\runtime"
    RMDir /r "$INSTDIR\vendor"
    RMDir /r "$INSTDIR\media"
    RMDir /r "$INSTDIR\docs"
    RMDir /r "$INSTDIR\licenses"
    Delete "$INSTDIR\*.dll"
    Delete "$INSTDIR\${APP_EXE}"
  ${EndIf}

  SetOutPath "$INSTDIR"
  SetOverwrite on
  File /r "${STAGE}\*.*"

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  ; 清理旧版与开发期快捷方式，统一为「Matcha 社区版」
  Delete "$DESKTOP\${APP_NAME}.lnk"
  Delete "$DESKTOP\Matcha (地图社区版).lnk"
  RMDir /r "$SMPROGRAMS\${APP_NAME}"

  ; 开始菜单
  CreateDirectory "$SMPROGRAMS\${APP_DISPLAY}"
  CreateShortcut "$SMPROGRAMS\${APP_DISPLAY}\${APP_DISPLAY}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  CreateShortcut "$SMPROGRAMS\${APP_DISPLAY}\卸载 ${APP_DISPLAY}.lnk" "$INSTDIR\Uninstall.exe"

  ; 「应用和功能」卸载信息
  WriteRegStr   HKCU "${UNINST_KEY}" "DisplayName"          "${APP_DISPLAY}"
  WriteRegStr   HKCU "${UNINST_KEY}" "DisplayVersion"       "${VERSION}"
  WriteRegStr   HKCU "${UNINST_KEY}" "Publisher"            "${PUBLISHER}"
  WriteRegStr   HKCU "${UNINST_KEY}" "URLInfoAbout"         "${HOMEPAGE}"
  WriteRegStr   HKCU "${UNINST_KEY}" "DisplayIcon"          "$INSTDIR\${APP_EXE},0"
  WriteRegStr   HKCU "${UNINST_KEY}" "InstallLocation"      "$INSTDIR"
  WriteRegStr   HKCU "${UNINST_KEY}" "UninstallString"      '"$INSTDIR\Uninstall.exe"'
  WriteRegStr   HKCU "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" "$0"
SectionEnd

Section "桌面快捷方式" SecDesktop
  SetShellVarContext current
  CreateShortcut "$DESKTOP\${APP_DISPLAY}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
SectionEnd

Section "开机自动启动（静默驻留托盘）" SecAutostart
  ; 与程序内「设置 → 开机启动」同一注册表项，可随时在程序里关闭
  WriteRegStr HKCU "${RUN_KEY}" "${APP_NAME}" '"$INSTDIR\${APP_EXE}" --tray'
  DeleteRegValue HKCU "${APPROVED_KEY}" "${APP_NAME}"
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecMain}      "Matcha 主程序、内置运行环境与原生组件。"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop}   "在桌面创建 Matcha 快捷方式。"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecAutostart} "登录 Windows 后自动在托盘静默启动，可在程序设置中随时关闭。"
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Function un.onInit
  SetRegView 64
FunctionEnd

Section "Uninstall"
  SetShellVarContext current
  !insertmacro KillInstalledProcesses

  ; 仅删除指向本安装目录的自启项
  ReadRegStr $0 HKCU "${RUN_KEY}" "${APP_NAME}"
  StrCpy $1 '"$INSTDIR\${APP_EXE}" --tray'
  ${If} $0 == $1
    DeleteRegValue HKCU "${RUN_KEY}" "${APP_NAME}"
    DeleteRegValue HKCU "${APPROVED_KEY}" "${APP_NAME}"
  ${EndIf}

  Delete "$DESKTOP\${APP_DISPLAY}.lnk"
  Delete "$DESKTOP\${APP_NAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APP_DISPLAY}"
  RMDir /r "$SMPROGRAMS\${APP_NAME}"

  RMDir /r "$INSTDIR\backend"
  RMDir /r "$INSTDIR\native"
  RMDir /r "$INSTDIR\runtime"
  RMDir /r "$INSTDIR\vendor"
  RMDir /r "$INSTDIR\media"
  RMDir /r "$INSTDIR\docs"
  RMDir /r "$INSTDIR\licenses"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.md"
  Delete "$INSTDIR\*.txt"
  Delete "$INSTDIR\*.json"
  Delete "$INSTDIR\*.cmd"
  Delete "$INSTDIR\${APP_EXE}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"

  DeleteRegKey HKCU "${UNINST_KEY}"

  ${IfNot} ${Silent}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "是否同时删除本地设置、方案、登录状态与缓存？$\r$\n（选择「否」可在重新安装后继续使用）" IDNO skipData
      RMDir /r "$LOCALAPPDATA\${APP_ID}"
    skipData:
  ${EndIf}
SectionEnd
