use rfd::FileDialog;
use serde::{Deserialize, Serialize};
use slint::{Model, ModelRc, VecModel};
use std::{
    cell::RefCell,
    env,
    ffi::OsStr,
    fs,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    rc::Rc,
    time::Duration,
};

slint::include_modules!();

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
struct VmEntry {
    id: u64,
    name: String,
    disk_paths: Vec<String>,
    #[serde(default = "default_guest_os")]
    guest_os: String,
    #[serde(default = "default_ram_mb")]
    ram_mb: u32,
    #[serde(default = "default_cpus")]
    cpus: u16,
    #[serde(default)]
    iso_path: Option<String>,
    #[serde(default)]
    managed_disk: bool,
}

fn default_guest_os() -> String {
    "Ubuntu Linux".into()
}
fn default_ram_mb() -> u32 {
    4096
}
fn default_cpus() -> u16 {
    2
}

struct Processes(Vec<Option<Child>>);

impl Drop for Processes {
    fn drop(&mut self) {
        for child in self.0.iter_mut().flatten() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

fn store_path() -> Result<PathBuf, String> {
    let root = dirs::config_dir().ok_or("could not determine the user's config directory")?;
    Ok(root
        .join("CodeDriveRepeat")
        .join("VirtuFold")
        .join("slint-vm-list")
        .join("vms.json"))
}

fn default_vm_directory() -> Result<PathBuf, String> {
    dirs::home_dir()
        .map(|home| home.join("VMs"))
        .ok_or_else(|| "could not determine the user's home directory".into())
}

fn safe_disk_stem(name: &str) -> String {
    let name: String = name
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() || "-_".contains(character) {
                character
            } else {
                '_'
            }
        })
        .collect();
    let name = name.trim_matches('_');
    if name.is_empty() {
        "virtufold-vm-disk".into()
    } else {
        format!("{name}-disk")
    }
}

fn qemu_executable_on_path(tool: &str, path: &OsStr, windows: bool) -> Option<PathBuf> {
    let executable = if windows {
        format!("{tool}.exe")
    } else {
        tool.to_owned()
    };
    env::split_paths(path)
        .filter(|directory| directory.is_absolute())
        .map(|directory| directory.join(&executable))
        .find(|candidate| candidate.is_file())
}

fn qemu_executable(tool: &str) -> Result<PathBuf, String> {
    let path = env::var_os("PATH").unwrap_or_default();
    if let Some(binary) = qemu_executable_on_path(tool, &path, cfg!(windows)) {
        return Ok(binary);
    }
    #[cfg(windows)]
    if let Some(program_files) = env::var_os("ProgramFiles") {
        let binary = PathBuf::from(program_files)
            .join("qemu")
            .join(format!("{tool}.exe"));
        if binary.is_file() {
            return Ok(binary);
        }
    }
    Err(format!(
        "Could not find {tool} on PATH or in the standard QEMU install folder."
    ))
}

fn host_accelerator() -> &'static str {
    if cfg!(target_os = "windows") {
        "whpx"
    } else if cfg!(target_os = "linux") {
        "kvm"
    } else if cfg!(target_os = "macos") {
        "hvf"
    } else {
        "tcg"
    }
}

fn load_entries(path: &PathBuf) -> Result<Vec<VmEntry>, String> {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map_err(|error| format!("Could not parse {}: {error}", path.display())),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(error) => Err(format!("Could not read {}: {error}", path.display())),
    }
}

fn save_entries(path: &PathBuf, entries: &[VmEntry]) -> Result<(), String> {
    let parent = path.parent().ok_or("VM store has no parent directory")?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("Could not create {}: {error}", parent.display()))?;
    // shortcut: direct JSON write can be incomplete after a crash; use staged atomic replacement before production.
    let bytes = serde_json::to_vec_pretty(entries)
        .map_err(|error| format!("Could not encode VM metadata: {error}"))?;
    fs::write(path, bytes).map_err(|error| format!("Could not write {}: {error}", path.display()))
}

fn create_qcow2(path: &Path, size_gib: u64) -> Result<(), String> {
    if !(1..=2048).contains(&size_gib) {
        return Err("Disk size must be between 1 and 2048 GiB.".into());
    }
    let parent = path
        .parent()
        .ok_or_else(|| "Choose a disk path with a parent folder.".to_string())?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("Could not create {}: {error}", parent.display()))?;
    let staged = tempfile::Builder::new()
        .prefix(".virtufold-disk-")
        .suffix(".qcow2")
        .tempfile_in(parent)
        .map_err(|error| format!("Could not reserve a temporary disk path: {error}"))?
        .into_temp_path();
    let executable = qemu_executable("qemu-img")?;
    let output = Command::new(&executable)
        .args(["create", "-f", "qcow2"])
        .arg(staged.to_path_buf())
        .arg(format!("{size_gib}G"))
        .output()
        .map_err(|error| format!("Could not run {}: {error}", executable.display()))?;
    if !output.status.success() {
        return Err(format!(
            "qemu-img create failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    staged.persist_noclobber(path).map_err(|error| {
        format!(
            "Could not place the disk without overwriting a file: {}",
            error.error
        )
    })?;
    Ok(())
}

fn display_row(entry: &VmEntry) -> VmRow {
    VmRow {
        name: entry.name.clone().into(),
        guest_os: entry.guest_os.clone().into(),
        resources: format!("{} vCPU · {} MiB", entry.cpus, entry.ram_mb).into(),
        state: "Stopped".into(),
        accelerator: "Not selected".into(),
        disk_path: entry.disk_paths.join(", ").into(),
        can_start: entry.managed_disk,
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let path = store_path()?;
    let entries = Rc::new(RefCell::new(
        load_entries(&path).map_err(std::io::Error::other)?,
    ));
    let ui = MainWindow::new()?;
    let rows = Rc::new(VecModel::from(
        entries.borrow().iter().map(display_row).collect::<Vec<_>>(),
    ));
    ui.set_vms(ModelRc::from(rows.clone()));
    ui.set_host_accelerator(host_accelerator().to_uppercase().into());
    ui.set_wiz_disk_dir(
        default_vm_directory()?
            .to_string_lossy()
            .into_owned()
            .into(),
    );
    ui.set_message(
        format!(
            "VM metadata: {} · runtime state resets to Stopped on launch.",
            path.display()
        )
        .into(),
    );
    let processes = Rc::new(RefCell::new(Processes(
        std::iter::repeat_with(|| None)
            .take(entries.borrow().len())
            .collect(),
    )));
    let iso_ui = ui.as_weak();
    ui.on_browse_iso(move || {
        if let Some(path) = FileDialog::new()
            .add_filter("Disc images", &["iso", "img"])
            .set_title("Select bootable ISO image")
            .pick_file()
        {
            if let Some(ui) = iso_ui.upgrade() {
                ui.set_wiz_iso_path(path.to_string_lossy().into_owned().into());
            }
        }
    });

    let disk_dir_ui = ui.as_weak();
    ui.on_browse_disk_dir(move || {
        let directory = PathBuf::from(
            disk_dir_ui
                .upgrade()
                .map(|ui| ui.get_wiz_disk_dir().to_string())
                .unwrap_or_default(),
        );
        let directory = if directory.is_dir() {
            directory
        } else {
            match default_vm_directory() {
                Ok(directory) => directory,
                Err(error) => {
                    if let Some(ui) = disk_dir_ui.upgrade() {
                        ui.set_wiz_error(error.into());
                    }
                    return;
                }
            }
        };
        if let Err(error) = fs::create_dir_all(&directory) {
            if let Some(ui) = disk_dir_ui.upgrade() {
                ui.set_wiz_error(
                    format!("Could not create {}: {error}", directory.display()).into(),
                );
            }
            return;
        }
        if let Some(folder) = FileDialog::new()
            .set_directory(directory)
            .set_title("Select VM storage directory")
            .pick_folder()
        {
            if let Some(ui) = disk_dir_ui.upgrade() {
                ui.set_wiz_disk_dir(folder.to_string_lossy().into_owned().into());
            }
        }
    });

    let submit_ui = ui.as_weak();
    let create_rows = rows.clone();
    let create_entries = entries.clone();
    let create_processes = processes.clone();
    let save_path = path.clone();
    ui.on_submit_wizard(move || {
        let Some(ui) = submit_ui.upgrade() else { return };
        let name = ui.get_wiz_name().trim().to_owned();
        let name = name.trim();
        if name.is_empty() || name.chars().count() > 60 {
            ui.set_wiz_error("Enter a VM name from 1 to 60 characters.".into());
            return;
        }
        let guest_os = ui.get_wiz_os().trim().to_owned();
        if guest_os.is_empty() || guest_os.chars().count() > 60 {
            ui.set_wiz_error("Enter a guest profile from 1 to 60 characters.".into());
            return;
        }
        let mut updated = create_entries.borrow().clone();
        if updated
            .iter()
            .any(|entry| entry.name.eq_ignore_ascii_case(name))
        {
            ui.set_wiz_error("A VM with this name already exists.".into());
            return;
        }
        let size_gib = match ui.get_wiz_size_gib().trim().parse::<u64>() {
            Ok(size) if (1..=2048).contains(&size) => size,
            _ => {
                ui.set_wiz_error("Disk size must be a whole number from 1 to 2048 GiB.".into());
                return;
            }
        };
        let ram_mb = match ui.get_wiz_ram_mb().trim().parse::<u32>() {
            Ok(ram) if (512..=131_072).contains(&ram) => ram,
            _ => {
                ui.set_wiz_error("Memory must be a whole number from 512 to 131072 MiB.".into());
                return;
            }
        };
        let cpus = match ui.get_wiz_cpus().trim().parse::<u16>() {
            Ok(cpus) if (1..=64).contains(&cpus) => cpus,
            _ => {
                ui.set_wiz_error("CPU count must be a whole number from 1 to 64.".into());
                return;
            }
        };
        let directory = PathBuf::from(ui.get_wiz_disk_dir().trim());
        if directory.as_os_str().is_empty() {
            ui.set_wiz_error("Choose a VM storage directory.".into());
            return;
        }
        let disk_path = directory.join(format!("{}.qcow2", safe_disk_stem(&name)));
        let iso_path = ui.get_wiz_iso_path().trim().to_owned();
        if !iso_path.is_empty() && !Path::new(&iso_path).is_file() {
            ui.set_wiz_error("The selected ISO file does not exist or cannot be read.".into());
            return;
        }
        if let Err(error) = create_qcow2(&disk_path, size_gib) {
            ui.set_wiz_error(error.into());
            return;
        }
        let id = updated
            .iter()
            .map(|entry| entry.id)
            .max()
            .unwrap_or(0)
            .saturating_add(1);
        updated.push(VmEntry {
            id,
            name: name.to_owned(),
            disk_paths: vec![disk_path.to_string_lossy().into_owned()],
            guest_os,
            ram_mb,
            cpus,
            iso_path: (!iso_path.is_empty()).then_some(iso_path),
            managed_disk: true,
        });
        if let Err(error) = save_entries(&save_path, &updated) {
            let cleanup = fs::remove_file(&disk_path)
                .err()
                .map(|cleanup| format!(" The new disk could not be removed: {cleanup}"))
                .unwrap_or_default();
            ui.set_wiz_error(format!("VM metadata was not saved: {error}.{cleanup}").into());
            return;
        }
        let entry = updated.last().expect("new VM entry was just appended");
        create_rows.push(display_row(entry));
        let saved_name = entry.name.clone();
        create_entries.replace(updated);
        create_processes.borrow_mut().0.push(None);
        ui.set_show_wizard(false);
        ui.set_wiz_error("".into());
        ui.set_message(format!("Created {saved_name} and its QCOW2 disk. VM settings and ISO path are saved; guest boot remains a separate prototype step.").into());
    });

    let start_ui = ui.as_weak();
    let start_rows = rows.clone();
    let start_processes = processes.clone();
    ui.on_start_vm(move |index, accelerator| {
        let index = index as usize;
        let Some(row) = start_rows.row_data(index) else { return };
        let mut tracked = start_processes.borrow_mut();
        if index >= tracked.0.len() || tracked.0[index].is_some() { return; }
        let child = qemu_executable("qemu-system-x86_64")
            .map_err(std::io::Error::other)
            .and_then(|executable| {
                Command::new(executable)
                    .args(["-machine", "pc", "-m", "128M", "-nodefaults", "-display", "none", "-no-reboot", "-S", "-accel"])
                    .arg(accelerator.to_lowercase())
                    .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::inherit())
                    .spawn()
            });
        match child {
            Ok(process) => {
                tracked.0[index] = Some(process);
                start_rows.set_row_data(index, VmRow { name: row.name, guest_os: row.guest_os, resources: row.resources, state: "Process running · blank machine paused".into(), accelerator: format!("-accel {accelerator}").into(), disk_path: row.disk_path, can_start: row.can_start });
                if let Some(ui) = start_ui.upgrade() { ui.set_message(format!("Started a new empty QEMU process with explicit -accel {accelerator}; stored disk paths were not opened.").into()); }
            }
            Err(error) => {
                if let Some(ui) = start_ui.upgrade() { ui.set_message(format!("QEMU start failed with -accel {accelerator}: {error}. No fallback was attempted.").into()); }
            }
        }
    });

    let stop_ui = ui.as_weak();
    let stop_rows = rows.clone();
    let stop_processes = processes.clone();
    ui.on_stop_vm(move |index| {
        let index = index as usize;
        let mut tracked = stop_processes.borrow_mut();
        if index >= tracked.0.len() {
            return;
        }
        if let Some(mut child) = tracked.0[index].take() {
            let _ = child.kill();
            let _ = child.wait();
            if let Some(previous) = stop_rows.row_data(index) {
                stop_rows.set_row_data(
                    index,
                    VmRow {
                        name: previous.name,
                        guest_os: previous.guest_os,
                        resources: previous.resources,
                        state: "Stopped".into(),
                        accelerator: "Not selected".into(),
                        disk_path: previous.disk_path,
                        can_start: previous.can_start,
                    },
                );
            }
            if let Some(ui) = stop_ui.upgrade() {
                ui.set_message("Stopped only the QEMU child process started by this row.".into());
            }
        }
    });

    let timer_ui = ui.as_weak();
    let timer_rows = rows.clone();
    let timer_processes = processes.clone();
    let timer = slint::Timer::default();
    timer.start(
        slint::TimerMode::Repeated,
        Duration::from_millis(250),
        move || {
            let mut tracked = timer_processes.borrow_mut();
            for (index, child) in tracked.0.iter_mut().enumerate() {
                if let Some(process) = child {
                    if let Ok(Some(status)) = process.try_wait() {
                        *child = None;
                        if let Some(row) = timer_rows.row_data(index) {
                            timer_rows.set_row_data(
                                index,
                                VmRow {
                                    name: row.name,
                                    guest_os: row.guest_os,
                                    resources: row.resources,
                                    state: format!("Stopped · QEMU exited ({status})").into(),
                                    accelerator: row.accelerator,
                                    disk_path: row.disk_path,
                                    can_start: row.can_start,
                                },
                            );
                        }
                        if let Some(ui) = timer_ui.upgrade() {
                            ui.set_message(format!("A tracked QEMU child exited: {status}").into());
                        }
                    }
                }
            }
        },
    );

    let _keep_processes = processes;
    ui.run()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vm_entries_persist_names_and_disk_paths() {
        let entries = vec![VmEntry {
            id: 12,
            name: "Preview guest".into(),
            disk_paths: vec!["/vm/preview.qcow2".into()],
            guest_os: "Ubuntu Linux".into(),
            ram_mb: 4096,
            cpus: 2,
            iso_path: Some("/iso/ubuntu.iso".into()),
            managed_disk: true,
        }];
        let path = env::temp_dir().join(format!(
            "virtufold-slint-vm-list-test-{}-{}.json",
            std::process::id(),
            entries[0].id
        ));
        save_entries(&path, &entries).unwrap();
        assert_eq!(load_entries(&path).unwrap(), entries);
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn legacy_vm_entries_load_with_safe_defaults() {
        let entry: VmEntry =
            serde_json::from_str(r#"{"id":1,"name":"Legacy","disk_paths":["/old/disk.qcow2"]}"#)
                .unwrap();
        assert_eq!(entry.guest_os, "Ubuntu Linux");
        assert_eq!(entry.ram_mb, 4096);
        assert!(!entry.managed_disk);
    }

    #[test]
    fn qcow2_create_does_not_overwrite_an_existing_file() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("preview.qcow2");
        create_qcow2(&path, 1).unwrap();
        let original = fs::read(&path).unwrap();
        assert!(create_qcow2(&path, 1).is_err());
        assert_eq!(fs::read(path).unwrap(), original);
    }

    #[test]
    fn qemu_binary_discovery_uses_platform_executable_names() {
        let directory = tempfile::tempdir().unwrap();
        let linux_binary = directory.path().join("qemu-img");
        let windows_binary = directory.path().join("qemu-img.exe");
        fs::write(&linux_binary, b"").unwrap();
        fs::write(&windows_binary, b"").unwrap();
        let search_path = env::join_paths([directory.path()]).unwrap();
        assert_eq!(
            qemu_executable_on_path("qemu-img", &search_path, false),
            Some(linux_binary)
        );
        assert_eq!(
            qemu_executable_on_path("qemu-img", &search_path, true),
            Some(windows_binary)
        );
    }

    #[test]
    fn disk_filename_is_safe_and_stable() {
        assert_eq!(safe_disk_stem("Ubuntu Lab"), "Ubuntu_Lab-disk");
        assert_eq!(safe_disk_stem("../../"), "virtufold-vm-disk");
    }
}
