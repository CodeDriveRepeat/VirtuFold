package main

import (
	"context"
	"github.com/hashicorp/terraform-plugin-framework-validators/int64validator"
	"github.com/hashicorp/terraform-plugin-framework/path"
	"github.com/hashicorp/terraform-plugin-framework/resource"
	rs "github.com/hashicorp/terraform-plugin-framework/resource/schema"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/booldefault"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/boolplanmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/int64planmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/planmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/stringplanmodifier"
	"github.com/hashicorp/terraform-plugin-framework/schema/validator"
	"github.com/hashicorp/terraform-plugin-framework/types"
)

// Readiness is an apply-time gate, never a blocking read during plan or destroy.
type readinessResource struct{ c *client }

func (*readinessResource) Metadata(_ context.Context, q resource.MetadataRequest, s *resource.MetadataResponse) {
	s.TypeName = q.ProviderTypeName + "_guest_ready"
}
func (r *readinessResource) Configure(_ context.Context, q resource.ConfigureRequest, s *resource.ConfigureResponse) {
	if q.ProviderData != nil {
		var ok bool
		r.c, ok = q.ProviderData.(*client)
		if !ok {
			s.Diagnostics.AddError("Invalid provider configuration", "Expected VirtuFold client")
		}
	}
}
func (*readinessResource) Schema(_ context.Context, _ resource.SchemaRequest, s *resource.SchemaResponse) {
	fields := map[string]rs.Attribute{
		"id":              rs.StringAttribute{Computed: true, PlanModifiers: []planmodifier.String{stringplanmodifier.UseStateForUnknown()}},
		"vm_id":           stringField("VM whose successful OS setup must gate dependent resources."),
		"backend":         rs.StringAttribute{Computed: true, PlanModifiers: []planmodifier.String{stringplanmodifier.UseStateForUnknown()}},
		"timeout_seconds": rs.Int64Attribute{Optional: true, Validators: []validator.Int64{int64validator.Between(10, 1800)}, PlanModifiers: []planmodifier.Int64{int64planmodifier.RequiresReplace()}},
		"ready":           rs.BoolAttribute{Computed: true, Description: "Last successful apply-time check; not continuous monitoring."},
		"ssh_port":        rs.Int64Attribute{Computed: true},
	}
	fields["enabled"] = rs.BoolAttribute{Optional: true, Computed: true, Default: booldefault.StaticBool(true), PlanModifiers: []planmodifier.Bool{boolplanmodifier.RequiresReplace()}, Description: "False only for intentionally stopped guests; records ready=false without contacting the guest."}
	fields["power_operation_id"] = rs.StringAttribute{Optional: true, PlanModifiers: []planmodifier.String{stringplanmodifier.RequiresReplace()}, Description: "Reference virtufold_vm_power.operation_id to rerun readiness after managed power changes."}
	for _, name := range []string{"http_url", "http_contains"} {
		fields[name] = rs.StringAttribute{Optional: true, PlanModifiers: []planmodifier.String{stringplanmodifier.RequiresReplace()}}
	}
	for _, name := range []string{"address", "hostname", "ssh_host"} {
		fields[name] = rs.StringAttribute{Computed: true}
	}
	s.Schema = rs.Schema{Description: "Waits during apply for pinned SSH, cloud-init and optional HTTP readiness. Failure retains the VM; plan and teardown never wait for a guest.", Attributes: fields}
}
func (r *readinessResource) Create(ctx context.Context, q resource.CreateRequest, s *resource.CreateResponse) {
	var id, url, contains types.String
	var timeout types.Int64
	for name, target := range map[string]*types.String{"vm_id": &id, "http_url": &url, "http_contains": &contains} {
		s.Diagnostics.Append(q.Plan.GetAttribute(ctx, path.Root(name), target)...)
	}
	s.Diagnostics.Append(q.Plan.GetAttribute(ctx, path.Root("timeout_seconds"), &timeout)...)
	if s.Diagnostics.HasError() {
		return
	}
	if !uuid.MatchString(id.ValueString()) {
		s.Diagnostics.AddError("Invalid identity", "Expected VM UUID")
		return
	}
	var host struct {
		Direct   bool
		Machines []map[string]any
	}
	if err := r.c.call(ctx, "GET", "/api/host/inventory", nil, &host); err != nil {
		s.Diagnostics.AddError("Cannot inspect backend", err.Error())
		return
	}
	if !host.Direct {
		s.Diagnostics.AddError("Backend unavailable", "Automated guest checks require direct QEMU")
		return
	}
	seconds := int64(900)
	if !timeout.IsNull() {
		seconds = timeout.ValueInt64()
	}
	var out struct {
		Ready                      bool
		Address, Hostname, SshHost string
		SshPort                    int64
	}
	var enabled types.Bool
	s.Diagnostics.Append(q.Plan.GetAttribute(ctx, path.Root("enabled"), &enabled)...)
	if s.Diagnostics.HasError() {
		return
	}
	if !enabled.IsNull() && !enabled.ValueBool() {
		vm, err := findDevice(host.Machines, id.ValueString())
		if err != nil || vm == nil || vm["state"] != "shut off" {
			s.Diagnostics.AddError("Readiness cannot be disabled for a running or unresolved VM", "Disable checks only for an intentionally stopped VM; otherwise enable readiness and fix the guest")
			return
		}
	} else {
		if err := r.c.call(ctx, "POST", "/api/persistent-vms/"+id.ValueString()+"/cloud-ready", map[string]any{"timeoutSeconds": seconds, "httpUrl": url.ValueString(), "httpContains": contains.ValueString()}, &out); err != nil {
			s.Diagnostics.AddError("Guest is not ready; VM retained", err.Error())
			return
		}
		if !out.Ready {
			s.Diagnostics.AddError("Guest is not ready; VM retained", "The service did not confirm readiness")
			return
		}
	}

	s.State.Raw = q.Plan.Raw
	s.State.Schema = q.Plan.Schema
	for name, value := range map[string]any{"id": id.ValueString(), "backend": "direct-qemu", "ready": out.Ready, "address": out.Address, "hostname": out.Hostname, "ssh_host": out.SshHost, "ssh_port": out.SshPort} {
		s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root(name), value)...)
	}
}
func (r *readinessResource) Read(ctx context.Context, q resource.ReadRequest, s *resource.ReadResponse) {
	var id, backend types.String
	s.Diagnostics.Append(q.State.GetAttribute(ctx, path.Root("vm_id"), &id)...)
	s.Diagnostics.Append(q.State.GetAttribute(ctx, path.Root("backend"), &backend)...)
	if s.Diagnostics.HasError() {
		return
	}
	var host struct {
		Direct   bool
		Machines []struct {
			ID, State string
			Managed   *bool
			Error     any
		}
	}
	if err := r.c.call(ctx, "GET", "/api/host/inventory", nil, &host); err != nil {
		s.Diagnostics.AddError("Cannot inspect VM; state retained", err.Error())
		return
	}
	if !host.Direct || backend.ValueString() != "direct-qemu" {
		s.Diagnostics.AddError("Backend changed; state retained", "Reopen the original backend for this workspace")
		return
	}
	if host.Machines == nil {
		s.Diagnostics.AddError("Inventory incomplete; state retained", "Host inventory is missing machines")
		return
	}
	for _, vm := range host.Machines {
		if vm.ID == id.ValueString() {
			if (vm.Managed != nil && !*vm.Managed) || vm.Error != nil || vm.State == "unknown" {
				s.Diagnostics.AddError("VM state unresolved", "Inspect the VM in the portal")
			}
			return
		}
	}
	s.State.RemoveResource(ctx)
}
func (*readinessResource) Update(_ context.Context, _ resource.UpdateRequest, s *resource.UpdateResponse) {
	s.Diagnostics.AddError("Replacement required", "Readiness configuration changes replace the gate, retaining the VM")
}
func (*readinessResource) Delete(context.Context, resource.DeleteRequest, *resource.DeleteResponse) {}
