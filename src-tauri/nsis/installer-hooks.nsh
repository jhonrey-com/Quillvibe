; Quillvibe Adobe-Style NSIS Installer & Uninstaller Customization
; Runs cleanly on fresh installs, upgrades, and uninstalls without removing user manuscripts.

!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP_STRETCH AspectFitHeight
!define MUI_HEADERIMAGE_UNBITMAP_STRETCH AspectFitHeight
!define MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH AspectFitHeight
!define MUI_UNWELCOMEFINISHPAGE_BITMAP_STRETCH AspectFitHeight
!define MUI_HEADERIMAGE_UNBITMAP "${__FILEDIR__}\..\icons\nsis-uninstaller-header.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${__FILEDIR__}\..\icons\nsis-uninstaller-sidebar.bmp"
!define MUI_UNICON "${__FILEDIR__}\..\icons\icon.ico"

; Custom Welcome & Finish Copy (plain human voice)
!define MUI_WELCOMEPAGE_TITLE "Install Quillvibe"
!define MUI_WELCOMEPAGE_TEXT "Setup will install Quillvibe Desktop on your computer.$\r$\n$\r$\nExisting manuscripts, Story Bibles, saved typefaces, cover projects, and settings are preserved across updates.$\r$\n$\r$\nClick Next to continue."
!define MUI_FINISHPAGE_TITLE "Quillvibe Is Ready"
!define MUI_FINISHPAGE_TEXT "Quillvibe Desktop has been installed cleanly and registered with your book workspace file types (.qv, .qvbible, .qvscene, .qvstyle, .qvdesign).$\r$\n$\r$\nClick Finish to close Setup."

; Custom Uninstaller Copy (explicitly protects local books unless user ticks Delete App Data)
!define MUI_UNCONFIRMPAGE_TEXT_TOP "Remove the Quillvibe Desktop application files from your computer. Your saved .qv books and manuscripts remain untouched unless you choose to delete app data below."
!define MUI_UNFINISHPAGE_TITLE "Quillvibe Removed"
!define MUI_UNFINISHPAGE_TEXT "Quillvibe application binaries and shortcuts have been removed cleanly from this device."

!macro NSIS_HOOK_PREINSTALL
  DetailPrint "Preparing Quillvibe Desktop workspace runtime..."
!macroend

!macro NSIS_HOOK_POSTINSTALL
  DetailPrint "Updating shell file associations (.qv, .qvbible, .qvscene, .qvstyle, .qvdesign)..."
  System::Call 'shell32.dll::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DetailPrint "Stopping background helpers and preserving local book archives..."
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DetailPrint "Refreshing Windows Explorer icon and association cache..."
  System::Call 'shell32.dll::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
