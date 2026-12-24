; Crochets de l'installeur Windows (NSIS) de Locaryn.
;
; L'application embarque la commande « locaryn » (locaryn.exe, à côté de
; l'application), mais son dossier n'était sur le PATH de personne : taper
; « locaryn » dans un terminal répondait « n'est pas reconnu ». L'installation
; — et chaque mise à jour, qui repasse par cet installeur — ajoute donc le
; dossier au PATH de l'utilisateur ; la désinstallation l'en retire.
;
; Le travail est fait par locaryn.exe lui-même (apps/cli/src/user_path.rs) :
; les chaînes NSIS s'arrêtent à 1024 caractères et tronqueraient un PATH plus
; long, et PowerShell bloquait l'installation sur une fenêtre figée.

; Le service (mode serveur), la CLI et locaryn-server tournent à côté de
; l'application, depuis ce même dossier : tant qu'ils vivent, Windows refuse
; de remplacer leur fichier, et la mise à jour s'arrêtait sur « Erreur lors de
; l'ouverture du fichier en écriture : locaryn-daemon.exe ». On les arrête
; avant de copier ; l'application relance le service au démarrage si le mode
; serveur était allumé.
; Attendre qu'un fichier du dossier d'installation soit libre (20 s au plus).
; Un processus tué met un instant à rendre son fichier, un antivirus qui
; l'analyse aussi : copier tout de suite échouait sur « ouverture du fichier
; en écriture ».
!macro LOCARYN_ATTENDRE_LIBRE FICHIER
  Push $1
  Push $2
  StrCpy $1 0
  ${Do}
    ${IfNot} ${FileExists} "${FICHIER}"
      ${Break}
    ${EndIf}
    ClearErrors
    FileOpen $2 "${FICHIER}" a
    ${IfNot} ${Errors}
      FileClose $2
      ${Break}
    ${EndIf}
    IntOp $1 $1 + 1
    ${If} $1 > 40
      ${Break}
    ${EndIf}
    Sleep 500
  ${Loop}
  Pop $2
  Pop $1
!macroend

; L'application elle-même aussi : une mise à jour lancée pendant qu'elle se
; ferme (elle arrête ses moteurs en sortant), une seconde instance ou un
; processus resté en arrière-plan gardaient locaryn-desktop.exe verrouillé.
;
; Seuls les programmes de ce dossier sont arrêtés, d'après leur chemin : par
; leur nom, `taskkill` emportait aussi le service d'une autre installation
; (paquet serveur, version portable). OUTIL est une copie de locaryn.exe hors
; du dossier, pour qu'il puisse arrêter celui qui s'y trouve.
!macro LOCARYN_ARRETER_COMPAGNONS OUTIL
  DetailPrint "Arret de Locaryn, de son service et de ses commandes"
  nsExec::Exec '"${OUTIL}" __arreter "$INSTDIR"'
  Pop $0
  ${If} $0 != 0
    ; Outil bloqué (antivirus, copie impossible) : à défaut, par les noms.
    nsExec::Exec 'taskkill /F /T /IM locaryn-daemon.exe'
    Pop $0
    nsExec::Exec 'taskkill /F /T /IM locaryn-server.exe'
    Pop $0
    nsExec::Exec 'taskkill /F /T /IM locaryn.exe'
    Pop $0
    ; Sans /T : lancé par la mise à jour automatique, l'installeur est un
    ; enfant de l'application et serait tué avec elle.
    nsExec::Exec 'taskkill /F /IM ${MAINBINARYNAME}.exe'
    Pop $0
  ${EndIf}
  !insertmacro LOCARYN_ATTENDRE_LIBRE "$INSTDIR\${MAINBINARYNAME}.exe"
  !insertmacro LOCARYN_ATTENDRE_LIBRE "$INSTDIR\locaryn-daemon.exe"
  !insertmacro LOCARYN_ATTENDRE_LIBRE "$INSTDIR\locaryn-server.exe"
  !insertmacro LOCARYN_ATTENDRE_LIBRE "$INSTDIR\locaryn.exe"
!macroend

; Retenu ici : dans une macro, __FILEDIR__ désigne le dossier de l'installeur.
!define LOCARYN_COMPAGNONS "${__FILEDIR__}\..\binaries"

!macro NSIS_HOOK_PREINSTALL
  InitPluginsDir
  ; Le même fichier est posé plus bas dans $INSTDIR : NSIS ne le range qu'une
  ; fois dans l'installeur. Le choix se fait dans la macro : le modèle de Tauri
  ; ne définit ARCH qu'après avoir inclus ces crochets.
  !if "${ARCH}" == "arm64"
    File "/oname=$PLUGINSDIR\locaryn-outil.exe" "${LOCARYN_COMPAGNONS}\locaryn-aarch64-pc-windows-msvc.exe"
  !else
    File "/oname=$PLUGINSDIR\locaryn-outil.exe" "${LOCARYN_COMPAGNONS}\locaryn-x86_64-pc-windows-msvc.exe"
  !endif
  !insertmacro LOCARYN_ARRETER_COMPAGNONS "$PLUGINSDIR\locaryn-outil.exe"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; La langue n'est retenue que par la page d'installation : après une
  ; installation silencieuse, le désinstalleur la demandait dans une fenêtre
  ; en anglais, et restait bloqué dessus avec /P.
  ReadRegStr $0 SHCTX "${MANUPRODUCTKEY}" "Installer Language"
  ${If} $0 == ""
    WriteRegStr SHCTX "${MANUPRODUCTKEY}" "Installer Language" $LANGUAGE
  ${EndIf}
  DetailPrint "Ajout de la commande locaryn au PATH de l'utilisateur"
  nsExec::Exec '"$INSTDIR\locaryn.exe" __path-add'
  Pop $0
!macroend

; ---------------------------------------------------------------------------
; Désinstallation : quoi garder, quoi effacer
;
; Le désinstalleur de Tauri n'offrait qu'une case, « Supprimer les données de
; l'application », et elle ne vidait que le cache d'affichage : réglages,
; conversations et modèles restaient sans un mot. Cette page la remplace.
; Rien n'est coché d'avance : désinstaller garde tout par défaut.
;
; Les tailles et l'effacement viennent de locaryn.exe (apps/cli/src/
; donnees.rs), qui connaît les dossiers choisis par la personne.
; ---------------------------------------------------------------------------
!include LogicLib.nsh
!include nsDialogs.nsh
!include WinMessages.nsh

Var LocEffReglages
Var LocEffModeles
Var LocEffMoteurs
Var LocEffCreations
Var LocCaseReglages
Var LocCaseModeles
Var LocCaseMoteurs
Var LocCaseCreations
Var LocListe
Var LocHaut

; Ajoute une case si la catégorie existe sur le disque.
!macro LOCARYN_CASE CLE VARIABLE_CASE VARIABLE_ETAT TITRE_FR TITRE_EN
  StrCpy ${VARIABLE_CASE} 0
  ReadINIStr $R0 "$PLUGINSDIR\donnees.ini" "${CLE}" "present"
  ${If} $R0 == "1"
    ReadINIStr $R1 "$PLUGINSDIR\donnees.ini" "${CLE}" "taille"
    ${If} $LANGUAGE == 1036
      StrCpy $R2 "${TITRE_FR} ($R1)"
    ${Else}
      StrCpy $R2 "${TITRE_EN} ($R1)"
    ${EndIf}
    ${NSD_CreateCheckbox} 0 $LocHautu 100% 12u $R2
    Pop ${VARIABLE_CASE}
    ${If} ${VARIABLE_ETAT} == 1
      ${NSD_Check} ${VARIABLE_CASE}
    ${EndIf}
    IntOp $LocHaut $LocHaut + 16
  ${EndIf}
!macroend

!macro LOCARYN_LIRE_CASE VARIABLE_CASE VARIABLE_ETAT CLE
  StrCpy ${VARIABLE_ETAT} 0
  ${If} ${VARIABLE_CASE} <> 0
    ${NSD_GetState} ${VARIABLE_CASE} $R0
    ${If} $R0 == ${BST_CHECKED}
      StrCpy ${VARIABLE_ETAT} 1
      StrCpy $LocListe "$LocListe,${CLE}"
    ${EndIf}
  ${EndIf}
!macroend

UninstPage custom un.LocarynChoix un.LocarynChoixFait

Function un.LocarynChoix
  ; Mise à jour ou désinstallation sans question : on ne demande rien, donc on
  ; n'efface rien.
  ${If} ${Silent}
    Abort
  ${EndIf}
  ${un.GetParameters} $R0
  ClearErrors
  ${un.GetOptions} $R0 "/UPDATE" $R1
  ${IfNot} ${Errors}
    Abort
  ${EndIf}
  ClearErrors
  ${un.GetOptions} $R0 "/P" $R1
  ${IfNot} ${Errors}
    Abort
  ${EndIf}

  InitPluginsDir
  ${IfNot} ${FileExists} "$PLUGINSDIR\donnees.ini"
    ; Avec la page, /DELETEAPPDATA coche seulement la première case.
    ClearErrors
    ${un.GetOptions} $R0 "/DELETEAPPDATA" $R1
    ${IfNot} ${Errors}
      StrCpy $LocEffReglages 1
    ${EndIf}
    nsExec::Exec '"$INSTDIR\locaryn.exe" __donnees-inventaire "$PLUGINSDIR\donnees.ini"'
    Pop $R0
  ${EndIf}

  nsDialogs::Create 1018
  Pop $R0
  ${If} $R0 == error
    Abort
  ${EndIf}
  ; MUI2 est inclus par le modèle avant ces crochets.
  ${If} $LANGUAGE == 1036
    !insertmacro MUI_HEADER_TEXT "Désinstaller Locaryn" "Choisissez ce que vous gardez."
    ${NSD_CreateLabel} 0 0 100% 26u "Locaryn va être désinstallé. Vos données sont gardées, sauf ce que vous cochez ici. L'effacement est définitif."
  ${Else}
    !insertmacro MUI_HEADER_TEXT "Uninstall Locaryn" "Choose what you keep."
    ${NSD_CreateLabel} 0 0 100% 26u "Locaryn will be uninstalled. Your data is kept, except what you tick here. Erasing is permanent."
  ${EndIf}
  Pop $R0
  StrCpy $LocHaut 32
  !insertmacro LOCARYN_CASE "reglages" $LocCaseReglages $LocEffReglages "Réglages, conversations, comptes et morphs" "Settings, conversations, accounts and morphs"
  !insertmacro LOCARYN_CASE "modeles" $LocCaseModeles $LocEffModeles "Modèles téléchargés" "Downloaded models"
  !insertmacro LOCARYN_CASE "moteurs" $LocCaseMoteurs $LocEffMoteurs "Moteurs, passerelles et outils" "Engines, gateways and tools"
  !insertmacro LOCARYN_CASE "creations" $LocCaseCreations $LocEffCreations "Images, voix et pièces jointes" "Images, voices and attachments"
  ; Cette page tient lieu de confirmation : son bouton désinstalle.
  GetDlgItem $R0 $HWNDPARENT 1
  ${If} $LANGUAGE == 1036
    SendMessage $R0 ${WM_SETTEXT} 0 "STR:Désinstaller"
  ${Else}
    SendMessage $R0 ${WM_SETTEXT} 0 "STR:Uninstall"
  ${EndIf}
  nsDialogs::Show
FunctionEnd

Function un.LocarynChoixFait
  StrCpy $LocListe ""
  !insertmacro LOCARYN_LIRE_CASE $LocCaseReglages $LocEffReglages "reglages"
  !insertmacro LOCARYN_LIRE_CASE $LocCaseModeles $LocEffModeles "modeles"
  !insertmacro LOCARYN_LIRE_CASE $LocCaseMoteurs $LocEffMoteurs "moteurs"
  !insertmacro LOCARYN_LIRE_CASE $LocCaseCreations $LocEffCreations "creations"
  ; Sauter la page de confirmation d'origine : sa case « Supprimer les données
  ; de l'application » ferait doublon avec celles d'ici.
  SendMessage $HWNDPARENT 0x408 2 0
  Abort
FunctionEnd

!macro NSIS_HOOK_PREUNINSTALL
  InitPluginsDir
  CopyFiles /SILENT "$INSTDIR\locaryn.exe" "$PLUGINSDIR\locaryn-outil.exe"
  !insertmacro LOCARYN_ARRETER_COMPAGNONS "$PLUGINSDIR\locaryn-outil.exe"
  ${If} $UpdateMode <> 1
    ; Sans page (/S ou /P), le drapeau /DELETEAPPDATA est le seul moyen de
    ; demander l'effacement ; le modèle de Tauri ne le lit pas lui-même.
    ${If} ${Silent}
    ${OrIf} $PassiveMode = 1
      ${un.GetParameters} $R0
      ClearErrors
      ${un.GetOptions} $R0 "/DELETEAPPDATA" $R1
      ${IfNot} ${Errors}
        StrCpy $DeleteAppDataCheckboxState 1
      ${EndIf}
    ${EndIf}
    ; La case du modèle Tauri veut dire la même chose que notre première case :
    ; elles s'accordent dans les deux sens.
    ${If} $LocEffReglages == 1
      StrCpy $DeleteAppDataCheckboxState 1
    ${ElseIf} $DeleteAppDataCheckboxState = 1
      StrCpy $LocListe "$LocListe,reglages"
    ${EndIf}
    ${If} $LocListe != ""
      DetailPrint "Effacement des donnees choisies"
      nsExec::ExecToLog '"$INSTDIR\locaryn.exe" __donnees-effacer "$LocListe"'
      Pop $0
      ${If} $0 != 0
      ${AndIfNot} ${Silent}
        ${If} $LANGUAGE == 1036
          MessageBox MB_OK|MB_ICONEXCLAMATION "Certains fichiers n'ont pas pu être effacés. La liste est dans :$\r$\n$TEMP\locaryn-effacement.log"
        ${Else}
          MessageBox MB_OK|MB_ICONEXCLAMATION "Some files could not be erased. They are listed in:$\r$\n$TEMP\locaryn-effacement.log"
        ${EndIf}
      ${EndIf}
    ${EndIf}
  ${EndIf}
  DetailPrint "Retrait de la commande locaryn du PATH de l'utilisateur"
  nsExec::Exec '"$INSTDIR\locaryn.exe" __path-remove'
  Pop $0
!macroend
