package main

import (
	"context"
	"github.com/hashicorp/terraform-plugin-framework/path"
	"github.com/hashicorp/terraform-plugin-framework/resource"
	rs "github.com/hashicorp/terraform-plugin-framework/resource/schema"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/listplanmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/planmodifier"
	"github.com/hashicorp/terraform-plugin-framework/types"
)

type deploymentCheck struct{ c *client }

func (*deploymentCheck) Metadata(_ context.Context, q resource.MetadataRequest, s *resource.MetadataResponse) {
	s.TypeName = q.ProviderTypeName + "_deployment_check"
}
func (r *deploymentCheck) Configure(_ context.Context, q resource.ConfigureRequest, s *resource.ConfigureResponse) {
	if q.ProviderData != nil {
		var ok bool
		r.c, ok = q.ProviderData.(*client)
		if !ok {
			s.Diagnostics.AddError("Invalid configuration", "Expected VirtuFold client")
		}
	}
}
func (*deploymentCheck) Schema(_ context.Context, _ resource.SchemaRequest, s *resource.SchemaResponse) {
	s.Schema = rs.Schema{Description: "Apply-time combined capacity check. Not a capacity reservation: every VM creation and start independently enforces the current host reserve. Reads and deletion never block teardown.", Attributes: map[string]rs.Attribute{
		"id": rs.StringAttribute{Computed: true}, "ready": rs.BoolAttribute{Computed: true},
		"vms": rs.ListNestedAttribute{Required: true, PlanModifiers: []planmodifier.List{listplanmodifier.RequiresReplace()}, NestedObject: rs.NestedAttributeObject{Attributes: map[string]rs.Attribute{"name": rs.StringAttribute{Required: true}, "cpu": rs.Int64Attribute{Required: true}, "ram_mib": rs.Int64Attribute{Required: true}, "disk_gib": rs.Int64Attribute{Required: true}}}},
	}}
}
func (r *deploymentCheck) Create(ctx context.Context, q resource.CreateRequest, s *resource.CreateResponse) {
	if !checkCapacity(ctx, r.c, q.Plan, &s.Diagnostics) {
		return
	}
	s.State.Raw = q.Plan.Raw
	s.State.Schema = q.Plan.Schema
	s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("id"), "deployment")...)
	s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("ready"), types.BoolValue(true))...)
}
func (*deploymentCheck) Read(context.Context, resource.ReadRequest, *resource.ReadResponse) {}
func (*deploymentCheck) Update(_ context.Context, _ resource.UpdateRequest, s *resource.UpdateResponse) {
	s.Diagnostics.AddError("Replacement required", "Changing the deployment budget reruns the check")
}
func (*deploymentCheck) Delete(context.Context, resource.DeleteRequest, *resource.DeleteResponse) {}
