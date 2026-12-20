fn main() {
    println!("cargo:rerun-if-changed=../../ui/app/dist");
    tauri_build::build()
}
