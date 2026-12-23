terraform {
  required_version = ">= 1.10, < 2.0"
  required_providers {
    virtufold = {
      source  = "registry.opentofu.org/codedriverepeat/virtufold"
      version = "0.3.0"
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
