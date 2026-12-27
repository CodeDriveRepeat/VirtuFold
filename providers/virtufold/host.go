package main

import (
	"context"
	"fmt"
	"github.com/hashicorp/terraform-plugin-framework/datasource"
	ds "github.com/hashicorp/terraform-plugin-framework/datasource/schema"
	"github.com/hashicorp/terraform-plugin-framework/diag"
	"github.com/hashicorp/terraform-plugin-framework/path"
	"github.com/hashicorp/terraform-plugin-framework/types"
	"strings"
)

type hostSource struct{ c *client }

func (*hostSource) Metadata(_ context.Context, q datasource.MetadataRequest, s *datasource.MetadataResponse) {
	s.TypeName = q.ProviderTypeName + "_host"
}
func (*hostSource) Schema(_ context.Context, _ datasource.SchemaRequest, s *datasource.SchemaResponse) {
	s.Schema = ds.Schema{Description: "Checks the complete planned VM capacity against the host reserve before deployment. Existing names affect estimates only; VM mutations independently verify ownership and resources.", Attributes: map[string]ds.Attribute{
		"vms":   ds.ListNestedAttribute{Required: true, NestedObject: ds.NestedAttributeObject{Attributes: map[string]ds.Attribute{"name": ds.StringAttribute{Required: true}, "cpu": ds.Int64Attribute{Required: true}, "ram_mib": ds.Int64Attribute{Required: true}, "disk_gib": ds.Int64Attribute{Required: true, Description: "Storage budget including image/temporary copies."}}}},
		"ready": ds.BoolAttribute{Computed: true},
	}}
}
func (r *hostSource) Configure(_ context.Context, q datasource.ConfigureRequest, s *datasource.ConfigureResponse) {
	if q.ProviderData != nil {
		var ok bool
		r.c, ok = q.ProviderData.(*client)
		if !ok {
			s.Diagnostics.AddError("Invalid configuration", "Expected VirtuFold client")
		}
	}
}
func (r *hostSource) Read(ctx context.Context, q datasource.ReadRequest, s *datasource.ReadResponse) {
	if !checkCapacity(ctx, r.c, q.Config, &s.Diagnostics) {
		return
	}

	s.State.Raw = q.Config.Raw
	s.State.Schema = q.Config.Schema
	s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("ready"), true)...)
}

func checkCapacity(ctx context.Context, c *client, g getter, d *diag.Diagnostics) bool {
	var values types.List
	d.Append(g.GetAttribute(ctx, path.Root("vms"), &values)...)
	var vms []struct {
		Name types.String `tfsdk:"name"`
		CPU  types.Int64  `tfsdk:"cpu"`
		RAM  types.Int64  `tfsdk:"ram_mib"`
		Disk types.Int64  `tfsdk:"disk_gib"`
	}
	d.Append(values.ElementsAs(ctx, &vms, false)...)
	if d.HasError() {
		return false
	}
	if len(vms) < 1 || len(vms) > 64 {
		d.AddError("Invalid deployment", "Provide 1–64 planned VMs")
		return false
	}
	requests := []map[string]any{}
	for _, vm := range vms {
		if vm.Name.ValueString() == "" || vm.CPU.ValueInt64() < 1 || vm.RAM.ValueInt64() < 512 || vm.Disk.ValueInt64() < 1 {
			d.AddError("Invalid deployment", "Each VM needs a name, CPU, memory and storage budget")
			return false
		}
		requests = append(requests, map[string]any{"name": vm.Name.ValueString(), "cpu": vm.CPU.ValueInt64(), "ram": vm.RAM.ValueInt64(), "size": vm.Disk.ValueInt64()})
	}
	var result struct {
		Ready    bool
		Problems []string
	}
	if err := c.call(ctx, "POST", "/api/host/preflight", map[string]any{"requests": requests}, &result); err != nil {
		d.AddError("Host preflight unavailable", err.Error())
		return false
	}
	if !result.Ready {
		d.AddError("Host reserve prevents deployment", fmt.Sprintf("%s. Adjust the plan or host reserve in Settings.", strings.Join(result.Problems, " ")))
		return false
	}
	return true
}
