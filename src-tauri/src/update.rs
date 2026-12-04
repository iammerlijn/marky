// macOS: at start and with "Check for Updates…" (menu.rs), look for a newer release (the
// `latest.json` of the GitHub releases, see tauri.conf.json). When there is one, ask the user,
// then download and install it. The plugin checks the update with the public key in
// tauri.conf.json, not with an Apple signature.
// During the download the menu item says "Downloading Update…". A quit during the download
// stops the update: Marky asks again at the next start.
// After the install, Marky asks to restart. The restart closes the windows as Cmd+Q does, so each
// window asks about its unsaved changes (restart() in lib.rs). With "Later", the new version
// opens at the next start.
use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::AppHandle;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_updater::UpdaterExt;

// One check at a time: the check at start and the checks of the menu item.
static CHECKING: AtomicBool = AtomicBool::new(false);
// The version that is installed but waits for a restart ("Later"). This process is still the
// old version, so a new check would offer the same update again.
static INSTALLED: OnceLock<String> = OnceLock::new();

// `manual`: the user chose "Check for Updates…". Then Marky also tells when there is no update
// and when the check fails. The check at start says nothing then (offline, or no release).
pub fn check_in_background(app: &AppHandle, manual: bool) {
    // A dev build has no release to compare with.
    if cfg!(debug_assertions) {
        if manual {
            message(
                app,
                "A development build of Marky does not look for updates.",
            );
        }
        return;
    }
    if CHECKING.swap(true, Ordering::Relaxed) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        crate::menu::show_busy(&app, Some("Checking for Updates…"));
        if let Err(error) = check(&app, manual).await {
            eprintln!("marky: update check failed: {error}");
            if manual {
                app.dialog()
                    .message(format!("Marky could not look for updates.\n\n{error}"))
                    .kind(MessageDialogKind::Error)
                    .blocking_show();
            }
        }
        crate::menu::show_busy(&app, None);
        CHECKING.store(false, Ordering::Relaxed);
    });
}

fn message(app: &AppHandle, text: &str) {
    app.dialog()
        .message(text)
        .title("Update Marky")
        .show(|_| {});
}

async fn check(app: &AppHandle, manual: bool) -> tauri_plugin_updater::Result<()> {
    if let Some(version) = INSTALLED.get() {
        ask_restart(app, version);
        return Ok(());
    }
    let Some(update) = app.updater()?.check().await? else {
        if manual {
            message(
                app,
                &format!(
                    "Marky {} is the latest version.",
                    app.package_info().version
                ),
            );
        }
        return Ok(());
    };
    let install = app
        .dialog()
        .message(format!(
            "Marky {} is available. You have {}.",
            update.version, update.current_version
        ))
        .title("Update Marky")
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Install".into(),
            "Later".into(),
        ))
        .blocking_show();
    if !install {
        return Ok(());
    }
    crate::menu::show_busy(app, Some("Downloading Update…"));
    if let Err(error) = update.download_and_install(|_, _| {}, || {}).await {
        eprintln!("marky: update install failed: {error}");
        app.dialog()
            .message(format!(
                "Marky could not download or install the update.\n\n{error}"
            ))
            .kind(MessageDialogKind::Error)
            .blocking_show();
        return Ok(());
    }
    let _ = INSTALLED.set(update.version.clone());
    ask_restart(app, &update.version);
    Ok(())
}

fn ask_restart(app: &AppHandle, version: &str) {
    let restart = app
        .dialog()
        .message(format!(
            "Marky {version} is installed. Restart Marky to use it."
        ))
        .title("Update Marky")
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Restart Now".into(),
            "Later".into(),
        ))
        .blocking_show();
    if restart {
        crate::restart(app);
    }
}
