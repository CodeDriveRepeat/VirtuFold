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
variable "ssh_public_key" {
  type        = string
  description = "Your SSH public key; private keys and passwords must never enter this configuration."
}
variable "accelerator" {
  type    = string
  default = "tcg"
}
variable "image_url" {
  type        = string
  default     = "https://cloud-images.ubuntu.com/minimal/releases/noble/release-20261211/ubuntu-24.04-minimal-cloudimg-amd64.img"
  description = "New terminal workspaces pin the latest supported Ubuntu LTS here through an auto.tfvars file."
}
variable "image_sha256" {
  type    = string
  default = "998917f30f02a11770923b651ee0b8526b54096b375981b4b3d1fbf232e59b60"
}
locals {
  lab_cpu      = 2
  lab_ram_mib  = 1024
  lab_disk_gib = 8
  image_url    = var.image_url
  image_sha256 = var.image_sha256
  server       = <<-PYTHON
    from http.server import BaseHTTPRequestHandler, HTTPServer
    import urllib.request
    class Health(BaseHTTPRequestHandler):
        def do_GET(self):
            try:
                if self.server.server_name == 'worker':
                    assert b'web ready' in urllib.request.urlopen('http://10.70.1.30:8080', timeout=3).read(1024)
                self.send_response(200)
                self.end_headers()
                self.wfile.write((self.server.server_name + ' ready').encode())
            except Exception:
                self.send_error(503)
    server = HTTPServer(('0.0.0.0', 8080), Health)
    server.server_name = __import__('socket').gethostname()
    server.serve_forever()
  PYTHON
  service      = <<-UNIT
    [Unit]
    Description=VirtuFold lab health service
    After=network-online.target
    Wants=network-online.target
    [Service]
    ExecStart=/usr/bin/python3 /opt/virtufold-lab.py
    User=nobody
    Restart=on-failure
    [Install]
    WantedBy=multi-user.target
  UNIT
}
resource "virtufold_deployment_check" "lab" {
  vms = [for name in ["web", "worker"] : {
    name     = name
    cpu      = local.lab_cpu
    ram_mib  = local.lab_ram_mib
    disk_gib = local.lab_disk_gib * 2 + (name == "web" ? 1 : 0)
  }]
}
resource "virtufold_vnet" "lab" {
  depends_on = [virtufold_deployment_check.lab]
  name       = "AutomatedLab"
  cidr       = "10.70.0.0/16"
}
resource "virtufold_subnet" "lab" {
  name    = "LabSubnet"
  cidr    = "10.70.1.0/24"
  vnet_id = virtufold_vnet.lab.id
  mode    = "isolated"
}
resource "virtufold_vm" "web" {
  name         = "web"
  cpu          = local.lab_cpu
  ram_mib      = local.lab_ram_mib
  disk_gib     = local.lab_disk_gib
  network_id   = virtufold_subnet.lab.network_id
  accelerator  = var.accelerator
  image_url    = local.image_url
  image_sha256 = local.image_sha256
  ipv4_address = "10.70.1.30"
  cloud_init = {
    hostname       = "web"
    ssh_public_key = var.ssh_public_key
    files = {
      "/opt/virtufold-lab.py"                     = local.server
      "/etc/systemd/system/virtufold-lab.service" = local.service
    }
    commands = ["systemctl daemon-reload", "systemctl enable --now virtufold-lab.service"]
  }
}
resource "virtufold_disk" "web_data" {
  depends_on = [virtufold_deployment_check.lab]
  disk_gib   = 1
}
resource "virtufold_nic" "web_extra" {
  name       = "WebExtra"
  network_id = virtufold_subnet.lab.network_id
}
resource "virtufold_disk_attachment" "web_data" {
  vm_id   = virtufold_vm.web.id
  disk_id = virtufold_disk.web_data.id
}
resource "virtufold_nic_attachment" "web_extra" {
  vm_id  = virtufold_vm.web.id
  nic_id = virtufold_nic.web_extra.id
}
resource "virtufold_vm_power" "web" {
  depends_on = [virtufold_disk_attachment.web_data, virtufold_nic_attachment.web_extra]
  vm_id      = virtufold_vm.web.id
  running    = true
}
resource "virtufold_guest_ready" "web" {
  depends_on         = [virtufold_vm_power.web]
  power_operation_id = virtufold_vm_power.web.operation_id
  enabled            = virtufold_vm_power.web.running
  vm_id              = virtufold_vm.web.id
  http_url           = "http://127.0.0.1:8080"
  http_contains      = "web ready"
}
resource "virtufold_vm" "worker" {
  depends_on   = [virtufold_guest_ready.web]
  name         = "worker"
  cpu          = local.lab_cpu
  ram_mib      = local.lab_ram_mib
  disk_gib     = local.lab_disk_gib
  network_id   = virtufold_subnet.lab.network_id
  accelerator  = var.accelerator
  image_url    = local.image_url
  image_sha256 = local.image_sha256
  ipv4_address = "10.70.1.31"
  cloud_init = {
    hostname       = "worker"
    ssh_public_key = var.ssh_public_key
    files = {
      "/opt/virtufold-lab.py"                     = local.server
      "/etc/systemd/system/virtufold-lab.service" = local.service
    }
    commands = ["systemctl daemon-reload", "systemctl enable --now virtufold-lab.service"]
  }
}
resource "virtufold_vm_power" "worker" {
  vm_id   = virtufold_vm.worker.id
  running = true
}
resource "virtufold_guest_ready" "worker" {
  depends_on         = [virtufold_vm_power.worker]
  power_operation_id = virtufold_vm_power.worker.operation_id
  enabled            = virtufold_vm_power.worker.running
  vm_id              = virtufold_vm.worker.id
  http_url           = "http://127.0.0.1:8080"
  http_contains      = "worker ready"
}
output "lab" {
  value = { web = virtufold_guest_ready.web, worker = virtufold_guest_ready.worker }
}
