package main

import (
	"context"
	"fmt"
	"time"

	"github.com/hashicorp/terraform-plugin-framework/datasource"
	ds "github.com/hashicorp/terraform-plugin-framework/datasource/schema"
	"github.com/hashicorp/terraform-plugin-framework/diag"
	"github.com/hashicorp/terraform-plugin-framework/path"
	"github.com/hashicorp/terraform-plugin-framework/resource"
	rs "github.com/hashicorp/terraform-plugin-framework/resource/schema"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/boolplanmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/objectplanmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/planmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/stringplanmodifier"
	"github.com/hashicorp/terraform-plugin-framework/types"
)

func cloudFields(fields map[string]rs.Attribute) {
	for _, name := range []string{"iso", "image_url", "image_sha256", "ipv4_address"} {
		fields[name] = rs.StringAttribute{Optional: true, PlanModifiers: []planmodifier.String{stringplanmodifier.RequiresReplace()}}
	}
	fields["image_url"] = rs.StringAttribute{Optional: true, Description: "Dated official Ubuntu minimal amd64 QCOW2 URL; requires image_sha256, ipv4_address and cloud_init. Mutually exclusive with iso.", PlanModifiers: []planmodifier.String{stringplanmodifier.RequiresReplace()}}
	fields["running"] = rs.BoolAttribute{Optional: true, Computed: true, PlanModifiers: []planmodifier.Bool{boolplanmodifier.UseStateForUnknown()}, Description: "Optional desired power state. Omit for portal-managed power; new VMs start stopped. Explicit shutdown is graceful and retains the VM on failure."}
	fields["cloud_init"] = rs.SingleNestedAttribute{Optional: true, PlanModifiers: []planmodifier.Object{objectplanmodifier.RequiresReplace()}, Attributes: map[string]rs.Attribute{
		"hostname": rs.StringAttribute{Required: true}, "username": rs.StringAttribute{Optional: true}, "ssh_public_key": rs.StringAttribute{Required: true, Description: "Administrator public key only. Never place private keys or secrets in configuration."},
		"packages": rs.ListAttribute{Optional: true, ElementType: types.StringType}, "commands": rs.ListAttribute{Optional: true, ElementType: types.StringType, Description: "Commands run inside the guest by cloud-init."}, "files": rs.MapAttribute{Optional: true, ElementType: types.StringType},
	}}
}
func cloudValues(ctx context.Context, g getter, d *diag.Diagnostics) map[string]any {
	var value types.Object
	d.Append(g.GetAttribute(ctx, path.Root("cloud_init"), &value)...)
	if value.IsNull() || value.IsUnknown() {
		return nil
	}
	out := map[string]any{}
	for _, pair := range [][2]string{{"hostname", "hostname"}, {"username", "username"}, {"ssh_public_key", "sshPublicKey"}} {
		var v types.String
		d.Append(g.GetAttribute(ctx, path.Root("cloud_init").AtName(pair[0]), &v)...)
		if !v.IsNull() {
			out[pair[1]] = v.ValueString()
		}
	}
	for _, name := range []string{"packages", "commands"} {
		var v types.List
		d.Append(g.GetAttribute(ctx, path.Root("cloud_init").AtName(name), &v)...)
		if !v.IsNull() {
			var items []string
			d.Append(v.ElementsAs(ctx, &items, false)...)
			out[name] = items
		}
	}
	var files types.Map
	d.Append(g.GetAttribute(ctx, path.Root("cloud_init").AtName("files"), &files)...)
	if !files.IsNull() {
		var items map[string]string
		d.Append(files.ElementsAs(ctx, &items, false)...)
		out["files"] = items
	}
	return out
}
func (r *vfResource) ValidateConfig(ctx context.Context, q resource.ValidateConfigRequest, s *resource.ValidateConfigResponse) {
	if r.kind != "vm" {
		return
	}
	var iso, image, sha, ip types.String
	var cloud types.Object
	s.Diagnostics.Append(q.Config.GetAttribute(ctx, path.Root("iso"), &iso)...)
	s.Diagnostics.Append(q.Config.GetAttribute(ctx, path.Root("image_url"), &image)...)
	s.Diagnostics.Append(q.Config.GetAttribute(ctx, path.Root("image_sha256"), &sha)...)
	s.Diagnostics.Append(q.Config.GetAttribute(ctx, path.Root("ipv4_address"), &ip)...)
	s.Diagnostics.Append(q.Config.GetAttribute(ctx, path.Root("cloud_init"), &cloud)...)
	if iso.IsUnknown() || image.IsUnknown() {
		return
	}
	if iso.IsNull() == image.IsNull() {
		s.Diagnostics.AddError("Choose installation media", "Specify exactly one of iso or image_url.")
	}
	if !image.IsNull() && (sha.IsNull() || ip.IsNull() || cloud.IsNull()) {
		s.Diagnostics.AddError("Incomplete OS setup", "image_url requires image_sha256, ipv4_address and cloud_init.")
	}
	if !iso.IsNull() && (!sha.IsNull() || !ip.IsNull() || !cloud.IsNull()) {
		s.Diagnostics.AddError("Conflicting OS setup", "Cloud image settings require image_url instead of iso.")
	}
}
func (c *client) power(ctx context.Context, id string, running bool) error {
	action := "shutdown"
	if running {
		action = "start"
	}
	if err := c.call(ctx, "POST", "/api/persistent-vms/"+id+"/"+action, map[string]any{}, nil); err != nil {
		return err
	}
	deadline := time.Now().Add(2 * time.Minute)
	for time.Now().Before(deadline) {
		var rows []struct{ ID, State string }
		if err := c.call(ctx, "GET", "/api/persistent-vms", nil, &rows); err != nil {
			return err
		}
		for _, row := range rows {
			if row.ID == id && ((running && row.State == "running") || (!running && row.State == "shut off")) {
				return nil
			}
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(time.Second):
		}
	}
	return fmt.Errorf("graceful power transition timed out; VM retained")
}
func (r *vfResource) Update(ctx context.Context, q resource.UpdateRequest, s *resource.UpdateResponse) {
	if r.kind != "vm" {
		s.Diagnostics.AddError("Replacement required", "Definition changes require replacement.")
		return
	}
	var id types.String
	var running types.Bool
	s.Diagnostics.Append(q.State.GetAttribute(ctx, path.Root("id"), &id)...)
	s.Diagnostics.Append(q.Plan.GetAttribute(ctx, path.Root("running"), &running)...)
	if s.Diagnostics.HasError() {
		return
	}
	if !uuid.MatchString(id.ValueString()) {
		s.Diagnostics.AddError("Invalid identity", "Expected UUID")
		return
	}
	// Reuse Read's backend and ownership checks before changing power.
	read := resource.ReadResponse{State: q.State}
	r.Read(ctx, resource.ReadRequest{State: q.State}, &read)
	s.Diagnostics.Append(read.Diagnostics...)
	if s.Diagnostics.HasError() {
		return
	}
	if read.State.Raw.IsNull() {
		s.Diagnostics.AddError("VM disappeared", "Create a fresh plan before changing power")
		return
	}
	if err := r.c.power(ctx, id.ValueString(), running.ValueBool()); err != nil {
		s.Diagnostics.AddError("Power change failed; state retained", err.Error())
		return
	}
	s.State.Raw = q.Plan.Raw
	s.State.Schema = q.Plan.Schema
	power := "shut off"
	if running.ValueBool() {
		power = "running"
	}
	s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("power_state"), power)...)
}

type guestSource struct{ c *client }

func (*guestSource) Metadata(_ context.Context, q datasource.MetadataRequest, s *datasource.MetadataResponse) {
	s.TypeName = q.ProviderTypeName + "_guest"
}
func (*guestSource) Schema(_ context.Context, _ datasource.SchemaRequest, s *datasource.SchemaResponse) {
	fields := map[string]ds.Attribute{"vm_id": ds.StringAttribute{Required: true}, "timeout_seconds": ds.Int64Attribute{Optional: true}, "http_url": ds.StringAttribute{Optional: true}, "http_contains": ds.StringAttribute{Optional: true}}
	for _, name := range []string{"address", "hostname", "ssh_host"} {
		fields[name] = ds.StringAttribute{Computed: true}
	}
	fields["ssh_port"] = ds.Int64Attribute{Computed: true}
	fields["ready"] = ds.BoolAttribute{Computed: true}
	s.Schema = ds.Schema{Description: "Waits for pinned guest SSH, successful cloud-init and an optional HTTP check from inside the guest. Failure retains the VM resource.", Attributes: fields}
}
func (r *guestSource) Configure(_ context.Context, q datasource.ConfigureRequest, s *datasource.ConfigureResponse) {
	if q.ProviderData != nil {
		var ok bool
		r.c, ok = q.ProviderData.(*client)
		if !ok {
			s.Diagnostics.AddError("Invalid configuration", "Expected VirtuFold client")
		}
	}
}
func (r *guestSource) Read(ctx context.Context, q datasource.ReadRequest, s *datasource.ReadResponse) {
	var id, url, contains types.String
	var timeout types.Int64
	s.Diagnostics.Append(q.Config.GetAttribute(ctx, path.Root("vm_id"), &id)...)
	s.Diagnostics.Append(q.Config.GetAttribute(ctx, path.Root("http_url"), &url)...)
	s.Diagnostics.Append(q.Config.GetAttribute(ctx, path.Root("http_contains"), &contains)...)
	s.Diagnostics.Append(q.Config.GetAttribute(ctx, path.Root("timeout_seconds"), &timeout)...)
	if s.Diagnostics.HasError() {
		return
	}
	if !uuid.MatchString(id.ValueString()) {
		s.Diagnostics.AddError("Invalid identity", "Expected VM UUID")
		return
	}
	seconds := int64(900)
	if !timeout.IsNull() {
		seconds = timeout.ValueInt64()
	}
	var out struct {
		Ready                                 bool
		Address, Hostname, SshHost, CheckedAt string
		SshPort                               int64
	}
	if err := r.c.call(ctx, "POST", "/api/persistent-vms/"+id.ValueString()+"/cloud-ready", map[string]any{"timeoutSeconds": seconds, "httpUrl": url.ValueString(), "httpContains": contains.ValueString()}, &out); err != nil {
		s.Diagnostics.AddError("Guest is not ready; VM retained", err.Error())
		return
	}
	s.State.Raw = q.Config.Raw
	s.State.Schema = q.Config.Schema
	for name, value := range map[string]any{"ready": out.Ready, "address": out.Address, "hostname": out.Hostname, "ssh_host": out.SshHost, "ssh_port": out.SshPort} {
		s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root(name), value)...)
	}
}
