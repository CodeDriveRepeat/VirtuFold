terraform {
  required_version = ">= 1.13.13"
  required_providers {
    virtufold = {
      source  = "codedriverepeat/virtufold"
      version = "0.5.0"
    }
  }
}
provider "virtufold" {}
variable "iso_path" { type = string }
variable "accelerator" {
  type    = string
  default = "tcg"
}
variable "start_vm" {
  type    = bool
  default = false
}
resource "virtufold_vnet" "lab" {
  name = "DeviceLab"
  cidr = "10.72.0.0/16"
}
resource "virtufold_subnet" "lab" {
  name    = "DeviceSubnet"
  cidr    = "10.72.1.0/24"
  vnet_id = virtufold_vnet.lab.id
  mode    = "isolated"
}
resource "virtufold_vm" "lab" {
  name        = "DeviceVM"
  cpu         = 1
  ram_mib     = 512
  disk_gib    = 1
  iso         = var.iso_path
  accelerator = var.accelerator
  network_id  = virtufold_subnet.lab.network_id
  # Power is managed after attachment; do not also set running here.
}
resource "virtufold_disk" "data" {
  disk_gib = 1
  # Add lifecycle { prevent_destroy = true } for data that must survive teardown.
}
resource "virtufold_nic" "extra" {
  name       = "DeviceExtra"
  model      = "e1000e"
  network_id = virtufold_subnet.lab.network_id
}
resource "virtufold_disk_attachment" "data" {
  vm_id   = virtufold_vm.lab.id
  disk_id = virtufold_disk.data.id
}
resource "virtufold_nic_attachment" "extra" {
  vm_id  = virtufold_vm.lab.id
  nic_id = virtufold_nic.extra.id
}
resource "virtufold_vm_power" "lab" {
  depends_on = [virtufold_disk_attachment.data, virtufold_nic_attachment.extra]
  vm_id      = virtufold_vm.lab.id
  running    = var.start_vm
}
output "data_disk_id" { value = virtufold_disk.data.id }
