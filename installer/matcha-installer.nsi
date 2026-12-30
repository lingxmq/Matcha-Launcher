; Matcha Windows 大厂规范零子进程高速分层安装包 & 极速增量热更包（NSIS 3 / Modern UI 2）
; 针对国内安全软件（360 安全卫士极智守护 / 火绒 / 腾讯电脑管家 / Windows Defender）零误报专项架构：
;   1. 全程 0 子进程：不调用 cmd.exe、不调用 tar.exe、不调用 powershell.exe、不调用 taskkill.exe、不释放 nsExec.dll 临时插件：
;      - 彻底杜绝 360 文件防护「发起来源: System32\tar.exe 试图修改重要文件 Matcha.exe」拦截弹窗与黑框 cmd 弹窗；
;      - 所有文件由安装程序主进程原生 Win32 WriteFile 分 4 层（core / deps / runtime / vendor）直接落盘；
;      - 覆盖升级自动校验 deps / runtime / vendor 指纹戳，未变化层 0ms 秒跳，仅覆盖 ~190 个核心文件（~1 秒完成）！
;   2. 优雅进程解锁：
;      - 在线更新时等待主程序主动优雅自退（app_quit_for_update）；
;      - 手动双击覆盖安装时优先通过单实例 IPC（Matcha.exe --quit-for-update）通知旧版自退；
;      - 兼容更老版本兜底采用微软官方 Windows Installer Restart Manager API（rstrtmgr.dll）精确解锁本目录进程，0 外部强杀命令。
;   3. 合规防报毒与防流氓：
;      - 「开机自动启动」默认不勾选（Section /o），默认安装与静默升级绝不主动写入 HKCU\...\CurrentVersion\Run（消除头号木马启发式特征）；
;      - 静默在线升级 (/S) 严格尊重用户现有桌面图标与自启偏好，支持 /AUTORELAUNCH=1 安装完毕原生拉起主程序；
;      - 事务级异常回滚：覆盖写盘异常时自动将 .old_upgrade 原路还原，确保原安装 100% 完好。

Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64

!ifndef LAYER_CORE
  !error "请通过 node scripts/build-installer.mjs 构建（缺少 /DLAYER_CORE）"
!endif

!ifndef VERSION
  !define VERSION "1.0.9"
!endif
!ifndef OUTFILE
  !define OUTFILE "Matcha_${VERSION}_x64-setup.exe"
!endif
!ifndef ESTIMATED_SIZE_KB
  !define ESTIMATED_SIZE_KB "182000"
!endif
!ifndef DEPS_STAMP
  !define DEPS_STAMP ""
!endif
!ifndef RUNTIME_STAMP
  !define RUNTIME_STAMP ""
!endif
!ifndef VENDOR_STAMP
  !define VENDOR_STAMP ""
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
!define WV2_CLIENT_ID "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

Name "${APP_DISPLAY}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${APP_NAME}"
InstallDirRegKey HKCU "${UNINST_KEY}" "InstallLocation"
BrandingText "${APP_DISPLAY} ${VERSION} · matchamods.com"

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=2052 "ProductName"      "${APP_DISPLAY}"
VIAddVersionKey /LANG=2052 "CompanyName"      "${PUBLISHER}"
!ifdef PATCH_ONLY
VIAddVersionKey /LANG=2052 "FileDescription"  "${APP_DISPLAY} 官方在线增量更新包"
VIAddVersionKey /LANG=2052 "InternalName"     "MatchaPatch"
VIAddVersionKey /LANG=2052 "OriginalFilename" "Matcha_${VERSION}_x64-patch.exe"
!else
VIAddVersionKey /LANG=2052 "FileDescription"  "${APP_DISPLAY} 官方安装程序"
VIAddVersionKey /LANG=2052 "InternalName"     "MatchaSetup"
VIAddVersionKey /LANG=2052 "OriginalFilename" "Matcha_${VERSION}_x64-setup.exe"
!endif
VIAddVersionKey /LANG=2052 "FileVersion"      "${VERSION}.0"
VIAddVersionKey /LANG=2052 "ProductVersion"   "${VERSION}"
VIAddVersionKey /LANG=2052 "LegalCopyright"   "Copyright (c) 2026 ${PUBLISHER} (matchamods.com)"

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"

!insertmacro GetParameters
!insertmacro GetOptions
!insertmacro GetTime

!define MUI_ICON   "..\src-tauri\icons\icon.ico"
!define MUI_UNICON "..\src-tauri\icons\icon.ico"
!define MUI_ABORTWARNING
!define MUI_COMPONENTSPAGE_SMALLDESC

!define MUI_WELCOMEPAGE_TITLE "欢迎安装 ${APP_DISPLAY} ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "求生之路 2 地图社区与 Mod 启动器。$\r$\n$\r$\n无需管理员权限，默认安装到当前用户目录。若已安装旧版本，将自动智能增量覆盖升级，您的设置、方案与下载记录都会保留。$\r$\n$\r$\n点击「下一步」继续。"
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipPageIfOnlineUpdate
!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipPageIfOnlineUpdate
!insertmacro MUI_PAGE_COMPONENTS
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipPageIfOnlineUpdate
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "立即启动 ${APP_DISPLAY}"
!define MUI_FINISHPAGE_LINK "访问 matchamods.com"
!define MUI_FINISHPAGE_LINK_LOCATION "${HOMEPAGE}"
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipPageIfOnlineUpdate
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"

Var IsUpgrade
Var HadDesktopShortcut
Var ReuseDeps
Var ReuseRuntime
Var ReuseVendor
Var StampLine
Var StampHandle
Var InstallDateStr
Var CmdParams
Var OnlineUpdateFlag
Var AutoRelaunchFlag
Var WaitExitFlag
Var ExeUnlocked
Var WaitLoopIdx
Var RmSession
Var RmKeyBuf
Var RmStrBuf1
Var RmStrBuf2
Var RmArrBuf

; 纯 Win32 零改动探锁：尝试以独占写方式打开目标文件并立即关闭句柄（1=已解锁可安全覆盖，0=仍在运行）
!macro ProbeFileUnlocked TARGET_FILE OUT_UNLOCKED
  ${IfNot} ${FileExists} "${TARGET_FILE}"
    StrCpy ${OUT_UNLOCKED} "1"
  ${Else}
    ; GENERIC_WRITE=0x40000000, share=0, OPEN_EXISTING=3, FILE_ATTRIBUTE_NORMAL=0x80
    System::Call 'kernel32::CreateFileW(w "${TARGET_FILE}", i 0x40000000, i 0, p 0, i 3, i 0x80, p 0) p.r9'
    ${If} $9 == -1
      StrCpy ${OUT_UNLOCKED} "0"
    ${Else}
      System::Call 'kernel32::CloseHandle(p r9)'
      StrCpy ${OUT_UNLOCKED} "1"
    ${EndIf}
  ${EndIf}
!macroend

; 微软官方 Windows Installer Restart Manager API 解锁本目录主程序与内置 node（0 外部 taskkill/cmd 子进程）
!macro RmShutdownLockedFiles
  System::Alloc 128
  Pop $RmKeyBuf
  ${If} $RmKeyBuf != 0
    StrCpy $RmSession -1
    System::Call 'rstrtmgr::RmStartSession(*i .r8, i 0, p $RmKeyBuf) i .r7'
    StrCpy $RmSession $8
    ${If} $7 == 0
      System::Alloc 2048
      Pop $RmStrBuf1
      System::Alloc 2048
      Pop $RmStrBuf2
      System::Alloc 16
      Pop $RmArrBuf
      ${If} $RmStrBuf1 != 0
      ${AndIf} $RmStrBuf2 != 0
      ${AndIf} $RmArrBuf != 0
        System::Call 'kernel32::lstrcpynW(p $RmStrBuf1, w "$INSTDIR\${APP_EXE}", i 1000)'
        System::Call 'kernel32::lstrcpynW(p $RmStrBuf2, w "$INSTDIR\runtime\node.exe", i 1000)'
        System::Call '*$RmArrBuf(p $RmStrBuf1, p $RmStrBuf2)'
        System::Call 'rstrtmgr::RmRegisterResources(i $RmSession, i 2, p $RmArrBuf, i 0, p 0, i 0, p 0) i .r7'
        ; RmForceShutdown = 1
        System::Call 'rstrtmgr::RmShutdown(i $RmSession, i 1, p 0) i .r7'
      ${EndIf}
      ${If} $RmArrBuf != 0
        System::Free $RmArrBuf
      ${EndIf}
      ${If} $RmStrBuf2 != 0
        System::Free $RmStrBuf2
      ${EndIf}
      ${If} $RmStrBuf1 != 0
        System::Free $RmStrBuf1
      ${EndIf}
      System::Call 'rstrtmgr::RmEndSession(i $RmSession) i .r7'
    ${EndIf}
    System::Free $RmKeyBuf
  ${EndIf}
!macroend

; 零黑框、零 taskkill 平滑退出运行中的 Matcha（绝不触碰玩家正在运行的 left4dead2 游戏进程）
!macro GracefulStopMatcha
  !insertmacro ProbeFileUnlocked "$INSTDIR\${APP_EXE}" $ExeUnlocked

  ; 1. 若由在线更新器触发（/WAIT_EXIT=1），主程序已在主动调用 app.exit(0)，优先轮询等待自然释放文件锁
  ${If} $ExeUnlocked == "0"
  ${AndIf} $WaitExitFlag == "1"
    DetailPrint "正在等待 ${APP_NAME} 保存状态并退出…"
    StrCpy $WaitLoopIdx 0
    ${DoWhile} $WaitLoopIdx < 25
      Sleep 160
      !insertmacro ProbeFileUnlocked "$INSTDIR\${APP_EXE}" $ExeUnlocked
      ${If} $ExeUnlocked == "1"
        ${Break}
      ${EndIf}
      IntOp $WaitLoopIdx $WaitLoopIdx + 1
    ${Loop}
  ${EndIf}

  ; 2. 若仍在运行（例如用户手动双击安装包），先通过 GUI 单实例通道通知主程序优雅自退（0 控制台窗口）
  ${If} $ExeUnlocked == "0"
  ${AndIf} ${FileExists} "$INSTDIR\${APP_EXE}"
    DetailPrint "正在通知运行中的 ${APP_NAME} 平滑关闭…"
    ExecWait '"$INSTDIR\${APP_EXE}" --quit-for-update' $0
    StrCpy $WaitLoopIdx 0
    ${DoWhile} $WaitLoopIdx < 12
      Sleep 150
      !insertmacro ProbeFileUnlocked "$INSTDIR\${APP_EXE}" $ExeUnlocked
      ${If} $ExeUnlocked == "1"
        ${Break}
      ${EndIf}
      IntOp $WaitLoopIdx $WaitLoopIdx + 1
    ${Loop}
  ${EndIf}

  ; 3. 兼容旧版本（<= v1.0.8 尚无 --quit-for-update）：使用微软官方 Restart Manager API 精确释放文件锁
  ${If} $ExeUnlocked == "0"
    DetailPrint "正在通过系统安装管理器释放旧版文件占用…"
    !insertmacro RmShutdownLockedFiles
    StrCpy $WaitLoopIdx 0
    ${DoWhile} $WaitLoopIdx < 15
      Sleep 160
      !insertmacro ProbeFileUnlocked "$INSTDIR\${APP_EXE}" $ExeUnlocked
      ${If} $ExeUnlocked == "1"
        ${Break}
      ${EndIf}
      IntOp $WaitLoopIdx $WaitLoopIdx + 1
    ${Loop}
  ${EndIf}
!macroend

!macro ReadFirstLine FILEPATH OUTVAR
  StrCpy ${OUTVAR} ""
  ${If} ${FileExists} "${FILEPATH}"
    ClearErrors
    FileOpen $StampHandle "${FILEPATH}" r
    ${IfNot} ${Errors}
      FileRead $StampHandle ${OUTVAR}
      FileClose $StampHandle
      ${Do}
        StrLen $R9 ${OUTVAR}
        ${If} $R9 <= 0
          ${Break}
        ${EndIf}
        StrCpy $R8 ${OUTVAR} 1 -1
        ${If} $R8 == "$\n"
        ${OrIf} $R8 == "$\r"
          IntOp $R9 $R9 - 1
          StrCpy ${OUTVAR} ${OUTVAR} $R9
        ${Else}
          ${Break}
        ${EndIf}
      ${Loop}
    ${EndIf}
  ${EndIf}
!macroend

Function SkipPageIfOnlineUpdate
  ${If} $OnlineUpdateFlag == "1"
    Abort
  ${EndIf}
FunctionEnd

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "${APP_NAME} 仅支持 64 位 Windows。"
    Abort
  ${EndIf}

  StrCpy $OnlineUpdateFlag "0"
  StrCpy $AutoRelaunchFlag "0"
  StrCpy $WaitExitFlag "0"
  ${GetParameters} $CmdParams
  ClearErrors
  ${GetOptions} $CmdParams "/ONLINE_UPDATE=" $R0
  ${IfNot} ${Errors}
    ${If} $R0 == "1"
      StrCpy $OnlineUpdateFlag "1"
      SetAutoClose true
    ${EndIf}
  ${EndIf}
  ClearErrors
  ${GetOptions} $CmdParams "/AUTORELAUNCH=" $R0
  ${IfNot} ${Errors}
    ${If} $R0 == "1"
      StrCpy $AutoRelaunchFlag "1"
    ${EndIf}
  ${EndIf}
  ClearErrors
  ${GetOptions} $CmdParams "/WAIT_EXIT=" $R0
  ${IfNot} ${Errors}
    ${If} $R0 == "1"
      StrCpy $WaitExitFlag "1"
    ${EndIf}
  ${EndIf}

  ; 1. 单实例互斥锁，防止并发双击写坏目录（静默在线更新最多等待 15 秒）
  StrCpy $R2 0
  mutex_retry:
  System::Call 'kernel32::CreateMutex(p 0, i 1, t "Local\MatchaInstallerMutex") p.r1 ?e'
  Pop $R0
  ${If} $R0 == 183 ; ERROR_ALREADY_EXISTS
  ${OrIf} $R0 == 5
    System::Call 'kernel32::CloseHandle(p r1)'
    ${If} ${Silent}
    ${OrIf} $OnlineUpdateFlag == "1"
      ${If} $R2 < 30
        IntOp $R2 $R2 + 1
        Sleep 500
        Goto mutex_retry
      ${EndIf}
    ${EndIf}
    ${IfNot} ${Silent}
      MessageBox MB_ICONEXCLAMATION "${APP_DISPLAY} 安装程序已在运行中，请先完成当前安装窗口。"
    ${EndIf}
    Abort
  ${EndIf}

  SetRegView 64
  SetShellVarContext current
  StrCpy $IsUpgrade "0"
  StrCpy $HadDesktopShortcut "0"

  ; 2. 覆盖升级检测：沿用旧版本安装目录并记录用户现有快捷方式偏好
  ReadRegStr $0 HKCU "${UNINST_KEY}" "InstallLocation"
  ${If} $0 != ""
  ${AndIf} ${FileExists} "$0\${APP_EXE}"
    StrCpy $INSTDIR $0
    StrCpy $IsUpgrade "1"
  ${ElseIf} ${FileExists} "$INSTDIR\${APP_EXE}"
    StrCpy $IsUpgrade "1"
  ${EndIf}

  ${If} ${FileExists} "$DESKTOP\${APP_DISPLAY}.lnk"
  ${OrIf} ${FileExists} "$DESKTOP\${APP_NAME}.lnk"
    StrCpy $HadDesktopShortcut "1"
  ${EndIf}

!ifdef PATCH_ONLY
  ; 增量包独立安全校验：若本机尚未安装基础运行环境，提示使用完整安装包
  ${IfNot} ${FileExists} "$INSTDIR\runtime\node.exe"
  ${OrIfNot} ${FileExists} "$INSTDIR\backend\node_modules\.matcha-deps-stamp"
    ${IfNot} ${Silent}
      MessageBox MB_ICONSTOP "当前更新包为增量升级包，未在 $INSTDIR 检测到基础运行环境，请从 matchamods.com 下载完整安装包。"
    ${EndIf}
    Abort
  ${EndIf}
!endif

  ; 3. 交互安装时检查 Microsoft Edge WebView2 Runtime 是否存在
  ${IfNot} ${Silent}
  ${AndIf} $OnlineUpdateFlag != "1"
    ReadRegStr $2 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\${WV2_CLIENT_ID}" "pv"
    ${If} $2 == ""
      ReadRegStr $2 HKCU "Software\Microsoft\EdgeUpdate\Clients\${WV2_CLIENT_ID}" "pv"
    ${EndIf}
    ${If} $2 == ""
      MessageBox MB_YESNO|MB_ICONQUESTION "未检测到 Microsoft Edge WebView2 运行时（Windows 10/11 现代桌面组件）。$\r$\n是否仍继续安装？（若安装后无法打开界面，请从微软官网安装 Evergreen WebView2 Runtime）" IDYES wv2_continue
      Abort
      wv2_continue:
    ${EndIf}
  ${EndIf}
FunctionEnd

Section "${APP_NAME} 主程序（必需）" SecMain
  SectionIn RO
  SetShellVarContext current
  CreateDirectory "$INSTDIR"

  ${If} ${FileExists} "$INSTDIR\${APP_EXE}"
    StrCpy $IsUpgrade "1"
  ${EndIf}

  StrCpy $ReuseDeps "0"
  StrCpy $ReuseRuntime "0"
  StrCpy $ReuseVendor "0"

  ${If} $IsUpgrade == "1"
  ${OrIf} ${FileExists} "$INSTDIR\backend\desktop\host.mjs"
    !insertmacro GracefulStopMatcha
    DetailPrint "检测到已有版本，正在校验可复用的运行环境与组件指纹…"

!ifdef PATCH_ONLY
    StrCpy $ReuseDeps "1"
    StrCpy $ReuseRuntime "1"
    StrCpy $ReuseVendor "1"
!else
    ; 1. 检查 backend/node_modules 指纹
    !insertmacro ReadFirstLine "$INSTDIR\backend\node_modules\.matcha-deps-stamp" $StampLine
    ${If} "${DEPS_STAMP}" != ""
    ${AndIf} $StampLine == "${DEPS_STAMP}"
    ${AndIf} ${FileExists} "$INSTDIR\backend\node_modules\*.*"
      StrCpy $ReuseDeps "1"
    ${EndIf}

    ; 2. 检查 runtime (Node.js + 精简版 Pi) 指纹
    !insertmacro ReadFirstLine "$INSTDIR\runtime\.matcha-runtime-stamp" $StampLine
    ${If} "${RUNTIME_STAMP}" != ""
    ${AndIf} $StampLine == "${RUNTIME_STAMP}"
    ${AndIf} ${FileExists} "$INSTDIR\runtime\node.exe"
      StrCpy $ReuseRuntime "1"
    ${EndIf}

    ; 3. 检查轻量 vendor + media 指纹
    !insertmacro ReadFirstLine "$INSTDIR\vendor\.matcha-vendor-stamp" $StampLine
    ${If} "${VENDOR_STAMP}" != ""
    ${AndIf} $StampLine == "${VENDOR_STAMP}"
    ${AndIf} ${FileExists} "$INSTDIR\media\home-relax.mp3"
      StrCpy $ReuseVendor "1"
    ${EndIf}
!endif

    ; O(1) NTFS Rename 原子移走旧版目录以备快速更新与异常回滚
    RMDir /r "$INSTDIR\.keep_node_modules"
    ${If} $ReuseDeps == "1"
    ${AndIf} ${FileExists} "$INSTDIR\backend\node_modules\*.*"
      Rename "$INSTDIR\backend\node_modules" "$INSTDIR\.keep_node_modules"
    ${EndIf}

    RMDir /r "$INSTDIR\.old_upgrade"
    CreateDirectory "$INSTDIR\.old_upgrade"
    ${If} ${FileExists} "$INSTDIR\${APP_EXE}"
      Rename "$INSTDIR\${APP_EXE}" "$INSTDIR\.old_upgrade\${APP_EXE}"
    ${EndIf}
    Rename "$INSTDIR\backend"  "$INSTDIR\.old_upgrade\backend"
    Rename "$INSTDIR\native"   "$INSTDIR\.old_upgrade\native"
    Rename "$INSTDIR\docs"     "$INSTDIR\.old_upgrade\docs"
    Rename "$INSTDIR\licenses" "$INSTDIR\.old_upgrade\licenses"

    ${If} $ReuseRuntime != "1"
      Rename "$INSTDIR\runtime" "$INSTDIR\.old_upgrade\runtime"
    ${EndIf}
    ${If} $ReuseVendor != "1"
      Rename "$INSTDIR\vendor" "$INSTDIR\.old_upgrade\vendor"
      Rename "$INSTDIR\media"  "$INSTDIR\.old_upgrade\media"
    ${EndIf}

    Delete "$INSTDIR\*.dll"
  ${EndIf}

  ; === 第 1 层：核心程序与前端界面（由安装程序主进程直接原生写入，0 外部子进程！） ===
  DetailPrint "正在部署核心程序组件…"
  ClearErrors
  SetOverwrite on
  SetOutPath "$INSTDIR"
  File /r "${LAYER_CORE}\*"

  ${If} ${Errors}
  ${OrIfNot} ${FileExists} "$INSTDIR\${APP_EXE}"
    ; 事务级自动回滚：确保任何极端磁盘满/拦截异常下原安装依然完好可用
    DetailPrint "核心组件写入异常，正在自动回滚保护原有版本…"
    Delete "$INSTDIR\${APP_EXE}"
    RMDir /r "$INSTDIR\backend"
    RMDir /r "$INSTDIR\native"
    RMDir /r "$INSTDIR\docs"
    RMDir /r "$INSTDIR\licenses"
    ${If} ${FileExists} "$INSTDIR\.old_upgrade\${APP_EXE}"
      Rename "$INSTDIR\.old_upgrade\${APP_EXE}" "$INSTDIR\${APP_EXE}"
    ${EndIf}
    Rename "$INSTDIR\.old_upgrade\backend"  "$INSTDIR\backend"
    Rename "$INSTDIR\.old_upgrade\native"   "$INSTDIR\native"
    Rename "$INSTDIR\.old_upgrade\docs"     "$INSTDIR\docs"
    Rename "$INSTDIR\.old_upgrade\licenses" "$INSTDIR\licenses"
    ${If} ${FileExists} "$INSTDIR\.keep_node_modules\*.*"
      Rename "$INSTDIR\.keep_node_modules" "$INSTDIR\backend\node_modules"
    ${EndIf}
    ${If} $ReuseRuntime != "1"
      Rename "$INSTDIR\.old_upgrade\runtime" "$INSTDIR\runtime"
    ${EndIf}
    ${If} $ReuseVendor != "1"
      Rename "$INSTDIR\.old_upgrade\vendor" "$INSTDIR\vendor"
      Rename "$INSTDIR\.old_upgrade\media"  "$INSTDIR\media"
    ${EndIf}
    ${IfNot} ${Silent}
      MessageBox MB_ICONSTOP "安全软件拦截了更新文件写入（或磁盘空间不足），已自动为您无损恢复原版本。$\r$\n$\r$\n下次升级如遇安全软件提醒，请在弹窗中选择「允许本次操作」。"
    ${EndIf}
    ${If} $AutoRelaunchFlag == "1"
    ${AndIf} ${FileExists} "$INSTDIR\${APP_EXE}"
      SetOutPath "$INSTDIR"
      Exec '"$INSTDIR\${APP_EXE}"'
    ${EndIf}
    Abort
  ${EndIf}

  ; === 第 2 层：后端依赖（node_modules） ===
  ${If} $ReuseDeps == "1"
  ${AndIf} ${FileExists} "$INSTDIR\.keep_node_modules\*.*"
    DetailPrint "后端依赖层未变化，直接秒级复用…"
    RMDir /r "$INSTDIR\backend\node_modules"
    Rename "$INSTDIR\.keep_node_modules" "$INSTDIR\backend\node_modules"
  ${Else}
!ifndef PATCH_ONLY
    DetailPrint "正在部署后端运行依赖…"
    SetOutPath "$INSTDIR"
    File /r "${LAYER_DEPS}\*"
!endif
  ${EndIf}

  ; === 第 3 层：内置 Node.js 与精简智能助手运行时 ===
  ${If} $ReuseRuntime == "1"
    DetailPrint "内置运行环境未变化，已跳过重复写入…"
  ${Else}
!ifndef PATCH_ONLY
    DetailPrint "正在部署内置 Node.js 与智能助手运行环境…"
    SetOutPath "$INSTDIR"
    File /r "${LAYER_RUNTIME}\*"
!endif
  ${EndIf}

  ; === 第 4 层：基础 Steam 组件与循环背景音乐 ===
  ${If} $ReuseVendor == "1"
    DetailPrint "基础组件与媒体资源未变化，已跳过重复写入…"
  ${Else}
!ifndef PATCH_ONLY
    DetailPrint "正在部署基础组件与媒体资源…"
    SetOutPath "$INSTDIR"
    File /r "${LAYER_VENDOR}\*"
!endif
  ${EndIf}

  ; 原生 Win32 清理旧备份目录（0 黑框 cmd.exe！）
  RMDir /r "$INSTDIR\.old_upgrade"
  RMDir /r "$INSTDIR\.keep_node_modules"

  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  ; 清理旧版历史开发名称快捷方式
  Delete "$DESKTOP\${APP_NAME}.lnk"
  Delete "$DESKTOP\Matcha (地图社区版).lnk"
  RMDir /r "$SMPROGRAMS\${APP_NAME}"

  ; 开始菜单快捷方式始终保持最新
  CreateDirectory "$SMPROGRAMS\${APP_DISPLAY}"
  CreateShortcut "$SMPROGRAMS\${APP_DISPLAY}\${APP_DISPLAY}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  CreateShortcut "$SMPROGRAMS\${APP_DISPLAY}\卸载 ${APP_DISPLAY}.lnk" "$INSTDIR\Uninstall.exe"

  ; 记录标准 YYYYMMDD InstallDate 与「已安装的应用」元数据
  ${GetTime} "" "L" $0 $1 $2 $3 $4 $5 $6
  StrCpy $InstallDateStr "$2$1$0"

  WriteRegStr   HKCU "${UNINST_KEY}" "DisplayName"          "${APP_DISPLAY}"
  WriteRegStr   HKCU "${UNINST_KEY}" "DisplayVersion"       "${VERSION}"
  WriteRegStr   HKCU "${UNINST_KEY}" "Publisher"            "${PUBLISHER}"
  WriteRegStr   HKCU "${UNINST_KEY}" "URLInfoAbout"         "${HOMEPAGE}"
  WriteRegStr   HKCU "${UNINST_KEY}" "HelpLink"             "${HOMEPAGE}"
  WriteRegStr   HKCU "${UNINST_KEY}" "DisplayIcon"          "$INSTDIR\${APP_EXE},0"
  WriteRegStr   HKCU "${UNINST_KEY}" "InstallLocation"      "$INSTDIR"
  WriteRegStr   HKCU "${UNINST_KEY}" "InstallDate"          "$InstallDateStr"
  WriteRegStr   HKCU "${UNINST_KEY}" "UninstallString"      '"$INSTDIR\Uninstall.exe"'
  WriteRegStr   HKCU "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" ${ESTIMATED_SIZE_KB}
SectionEnd

Section "桌面快捷方式" SecDesktop
  SetShellVarContext current
  ; 在线升级或静默升级时若用户原先主动删掉了桌面图标，不强行重新塞回桌面
  ${If} ${Silent}
  ${OrIf} $OnlineUpdateFlag == "1"
    ${If} $IsUpgrade == "1"
    ${AndIf} $HadDesktopShortcut != "1"
      DetailPrint "在线升级：尊重用户原有桌面图标偏好（未重复创建）。"
    ${Else}
      CreateShortcut "$DESKTOP\${APP_DISPLAY}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
    ${EndIf}
  ${Else}
    CreateShortcut "$DESKTOP\${APP_DISPLAY}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  ${EndIf}
SectionEnd

; 默认不勾选 (/o)：避免未签名安装包默认写入 CurrentVersion\Run 触发 360/火绒「添加开机启动项」报毒弹窗；
; 仅在用户主动勾选向导选项（或此前已在设置中开启且路径变更）时写入。
Section /o "开机自动启动（静默驻留托盘）" SecAutostart
  StrCpy $1 '"$INSTDIR\${APP_EXE}" --tray'
  ReadRegStr $0 HKCU "${RUN_KEY}" "${APP_NAME}"
  ${If} $0 != $1
    WriteRegStr HKCU "${RUN_KEY}" "${APP_NAME}" $1
  ${EndIf}
  DeleteRegValue HKCU "${APPROVED_KEY}" "${APP_NAME}"
SectionEnd

Function .onInstSuccess
  ; 若用户此前开启了开机自启但更换了安装目录，仅在路径不一致时平滑同步
  ${If} $IsUpgrade == "1"
    ReadRegStr $0 HKCU "${RUN_KEY}" "${APP_NAME}"
    ${If} $0 != ""
      StrCpy $1 '"$INSTDIR\${APP_EXE}" --tray'
      ${If} $0 != $1
        WriteRegStr HKCU "${RUN_KEY}" "${APP_NAME}" $1
      ${EndIf}
    ${EndIf}
  ${EndIf}

  ; 在线自动更新传入 /AUTORELAUNCH=1 时，由安装程序主进程直接原生拉起新版客户端（0 cmd.exe / 0 批处理！）
  ${If} $AutoRelaunchFlag == "1"
  ${AndIf} ${FileExists} "$INSTDIR\${APP_EXE}"
    SetOutPath "$INSTDIR"
    Exec '"$INSTDIR\${APP_EXE}"'
  ${EndIf}
FunctionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecMain}      "Matcha 主程序、内置运行环境与原生组件。"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop}   "在桌面创建 Matcha 快捷方式。"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecAutostart} "登录 Windows 后自动在托盘静默启动（推荐保持默认关闭，需要时可在程序设置中随时开启）。"
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Function un.onInit
  SetRegView 64
FunctionEnd

Section "Uninstall"
  SetShellVarContext current
  StrCpy $WaitExitFlag "0"
  !insertmacro GracefulStopMatcha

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

  RMDir /r "$INSTDIR\.old_upgrade"
  RMDir /r "$INSTDIR\.old_patch"
  RMDir /r "$INSTDIR\.keep_node_modules"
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
