use serde::Serialize;
use std::process::Command;
use std::{env, path::Path};

#[derive(Debug, Serialize)]
pub struct HostCapabilities {
    pub platform: &'static str,
    pub kvm_device_present: bool,
    pub qemu_system_x86_64_present: bool,
}

/// Read-only inventory of well-known local capability markers; never opens devices or starts processes.
#[tauri::command]
pub fn probe_capabilities() -> HostCapabilities {
    let path = env::var_os("PATH").unwrap_or_default();
    let qemu = env::split_paths(&path).any(|dir| {
        let file = if cfg!(windows) {
            "qemu-system-x86_64.exe"
        } else {
            "qemu-system-x86_64"
        };
        Path::new(&dir).join(file).is_file()
    });
    HostCapabilities {
        platform: if cfg!(target_os = "linux") {
            "linux"
        } else if cfg!(windows) {
            "windows"
        } else {
            "other"
        },
        kvm_device_present: cfg!(target_os = "linux") && Path::new("/dev/kvm").exists(),
        qemu_system_x86_64_present: qemu,
    }
}

#[derive(Debug, Serialize)]
pub struct LibvirtDomainSummary {
    pub name: String,
    pub state: String,
}

/// Fetch only the host's libvirt domain names and current states; no VM lifecycle or console operations.
#[tauri::command]
pub fn list_libvirt_domains() -> Result<Vec<LibvirtDomainSummary>, String> {
    if !cfg!(target_os = "linux") {
        return Err("Live libvirt inventory is available only in the Linux preview".into());
    }
    let names = virsh(&["list", "--all", "--name"])?;
    names
        .lines()
        .filter(|name| !name.trim().is_empty())
        .map(|name| {
            let name = name.trim();
            let state = virsh(&["domstate", name])?;
            Ok(LibvirtDomainSummary {
                name: name.into(),
                state: state.trim().into(),
            })
        })
        .collect()
}

fn domain_names(output: &str) -> Vec<&str> {
    output
        .lines()
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .collect()
}

fn virsh(args: &[&str]) -> Result<String, String> {
    let output = Command::new("/usr/bin/virsh")
        .args(["--connect", "qemu:///system"])
        .args(args)
        .output()
        .map_err(|error| format!("Could not run local virsh: {error}"))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_owned());
    }
    String::from_utf8(output.stdout)
        .map_err(|error| format!("virsh returned invalid UTF-8: {error}"))
}

/// Subset of QMP command names represented by this non-transport prototype.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReadOnlyQmpCommand {
    QueryStatus,
    QueryCpusFast,
    QueryMemorySizeSummary,
}
impl ReadOnlyQmpCommand {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::QueryStatus => "query-status",
            Self::QueryCpusFast => "query-cpus-fast",
            Self::QueryMemorySizeSummary => "query-memory-size-summary",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Deserialize, Serialize)]
pub struct QmpRequest {
    pub execute: String,
    pub id: u64,
}
impl QmpRequest {
    pub fn read_only(command: ReadOnlyQmpCommand, id: u64) -> Self {
        Self {
            execute: command.as_str().into(),
            id,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "requires a local libvirt system connection; performs read-only inventory queries"]
    fn reads_existing_libvirt_domain_names_and_states() {
        let domains = list_libvirt_domains().expect("local libvirt inventory should be readable");
        assert!(!domains.is_empty());
        assert!(domains
            .iter()
            .all(|domain| !domain.name.is_empty() && !domain.state.is_empty()));
        eprintln!("Read {} libvirt domain summaries", domains.len());
    }

    #[test]
    fn live_inventory_names_ignore_blank_lines_and_trim_whitespace() {
        assert_eq!(domain_names(" alpha \n\n beta\n"), vec!["alpha", "beta"]);
    }

    #[test]
    fn qmp_prototype_only_serializes_allowlisted_read_commands() {
        let req = QmpRequest::read_only(ReadOnlyQmpCommand::QueryStatus, 7);
        assert_eq!(
            serde_json::to_string(&req).unwrap(),
            r#"{"execute":"query-status","id":7}"#
        );
        assert_eq!(
            ReadOnlyQmpCommand::QueryMemorySizeSummary.as_str(),
            "query-memory-size-summary"
        );
    }
}
