//! Ce que la vue web de Windows (WebView2) ajoute d'elle-même à l'interface.
//!
//! Sans réglage, WebView2 se comporte en navigateur Edge :
//!
//! - un clic droit hors des zones prises par l'application ouvrait le menu
//!   d'Edge (« Actualiser », « Enregistrer sous », « Imprimer », « Inspecter »,
//!   recherche Bing…) ;
//! - chaque champ de texte proposait l'historique de ce qui y avait été tapé
//!   (liens de dépôts, adresses) — la saisie automatique d'Edge ;
//! - un mot de passe tapé déclenchait « Enregistrer le mot de passe ? ».
//!
//! Le menu de l'application (`AppContextMenu`) remplace le premier ; les deux
//! autres n'ont pas d'équivalent à garder.

/// Retirer le menu d'Edge, la saisie automatique et l'enregistrement des mots
/// de passe d'une fenêtre de l'application.
pub fn epurer(fenetre: &tauri::WebviewWindow) {
    #[cfg(windows)]
    {
        let resultat = fenetre.with_webview(|vue| {
            if let Err(e) = unsafe { regler(&vue, true) } {
                tracing::warn!(erreur = %e, "réglages de WebView2 non appliqués");
            }
        });
        if let Err(e) = resultat {
            tracing::warn!(erreur = %e, "vue web inaccessible pour ses réglages");
        }
    }
    #[cfg(not(windows))]
    let _ = fenetre;
}

/// Le navigateur intégré garde son menu (ouvrir un lien, copier une image) :
/// seules la saisie automatique et l'enregistrement des mots de passe partent.
pub fn epurer_navigateur(vue: &tauri::Webview) {
    #[cfg(windows)]
    {
        let resultat = vue.with_webview(|v| {
            if let Err(e) = unsafe { regler(&v, false) } {
                tracing::warn!(erreur = %e, "réglages du navigateur intégré non appliqués");
            }
        });
        if let Err(e) = resultat {
            tracing::warn!(erreur = %e, "navigateur intégré inaccessible pour ses réglages");
        }
    }
    #[cfg(not(windows))]
    let _ = vue;
}

#[cfg(windows)]
unsafe fn regler(
    vue: &tauri::webview::PlatformWebview,
    sans_menu: bool,
) -> windows_core::Result<()> {
    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings4;
    use windows_core::Interface as _;

    let reglages = vue.controller().CoreWebView2()?.Settings()?;
    if sans_menu {
        reglages.SetAreDefaultContextMenusEnabled(false)?;
    }
    // Settings4 existe depuis le runtime WebView2 92 : un runtime plus ancien
    // garde la saisie automatique, sans rien casser.
    if let Ok(r4) = reglages.cast::<ICoreWebView2Settings4>() {
        r4.SetIsGeneralAutofillEnabled(false)?;
        r4.SetIsPasswordAutosaveEnabled(false)?;
    }
    Ok(())
}
