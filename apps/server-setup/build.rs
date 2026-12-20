use std::path::PathBuf;

fn main() {
    println!("cargo:rerun-if-changed=ui");
    println!("cargo:rerun-if-changed=../server/migrations");
    println!("cargo:rerun-if-env-changed=PMSG_SERVER_BIN");
    println!("cargo:rustc-check-cfg=cfg(has_embedded_server)");

    let profile = std::env::var("PROFILE").unwrap_or_else(|_| "debug".into());
    let manifest_dir = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let workspace_target = manifest_dir.join("../../target");

    let candidate = std::env::var("PMSG_SERVER_BIN")
        .ok()
        .map(PathBuf::from)
        .filter(|p| p.is_file())
        .or_else(|| {
            let p = workspace_target.join(&profile).join("pmsg-server.exe");
            p.is_file().then_some(p)
        })
        .or_else(|| {
            let p = workspace_target.join("release/pmsg-server.exe");
            p.is_file().then_some(p)
        })
        .or_else(|| {
            let p = workspace_target.join("debug/pmsg-server.exe");
            p.is_file().then_some(p)
        });

    if let Some(bin_path) = candidate {
        let canonical = std::fs::canonicalize(&bin_path).unwrap_or(bin_path);
        println!("cargo:rerun-if-changed={}", canonical.display());
        println!("cargo:rustc-cfg=has_embedded_server");
        println!(
            "cargo:rustc-env=EMBEDDED_SERVER_EXE={}",
            canonical.display()
        );
    }

    tauri_build::build()
}
