terraform {
  required_version = ">= 1.10, < 2.0"
  required_providers {
    virtufold = {
      source  = "registry.opentofu.org/codedriverepeat/virtufold"
      version = "0.1.1"
    }
  }
}
provider "virtufold" {}
resource "virtufold_vnet" "lab" {
  name = "TofuLab"
  cidr = "10.70.0.0/16"
}
resource "virtufold_subnet" "apps" {
  name    = "Applications"
  cidr    = "10.70.1.0/24"
  vnet_id = virtufold_vnet.lab.id
  mode    = "nat"
}
output "network_id" { value = virtufold_subnet.apps.network_id }

variable "iso_path" {
  type        = string
  description = "Absolute ISO path on the VirtuFold service host. Windows: use forward slashes."
}
variable "accelerator" {
  type        = string
  default     = "tcg"
  description = "Direct QEMU: select an available tcg/kvm/hvf/whpx accelerator. Ignored on libvirt."
}
resource "virtufold_vm" "linux" {
  name        = "TofuLinux"
  cpu         = 2
  ram_mib     = 2048
  disk_gib    = 16
  iso         = var.iso_path
  accelerator = var.accelerator
  network_id  = virtufold_subnet.apps.network_id
  lifecycle { prevent_destroy = true }
}
output "vm_id" { value = virtufold_vm.linux.id }
