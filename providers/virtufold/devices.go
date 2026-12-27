package main

import (
	"context"
	"crypto/rand"
	"fmt"
	"github.com/hashicorp/terraform-plugin-framework-validators/int64validator"
	"github.com/hashicorp/terraform-plugin-framework-validators/stringvalidator"
	"github.com/hashicorp/terraform-plugin-framework/diag"
	"github.com/hashicorp/terraform-plugin-framework/path"
	"github.com/hashicorp/terraform-plugin-framework/resource"
	rs "github.com/hashicorp/terraform-plugin-framework/resource/schema"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/int64planmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/planmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/stringdefault"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/stringplanmodifier"
	"github.com/hashicorp/terraform-plugin-framework/schema/validator"
	"github.com/hashicorp/terraform-plugin-framework/tfsdk"
	"github.com/hashicorp/terraform-plugin-framework/types"
)

type deviceResource struct {
	kind string
	c    *client
}

func (r *deviceResource) Metadata(_ context.Context, q resource.MetadataRequest, s *resource.MetadataResponse) {
	s.TypeName = q.ProviderTypeName + "_" + r.kind
}
func (r *deviceResource) Configure(_ context.Context, q resource.ConfigureRequest, s *resource.ConfigureResponse) {
	if q.ProviderData != nil {
		var ok bool
		r.c, ok = q.ProviderData.(*client)
		if !ok {
			s.Diagnostics.AddError("Invalid configuration", "Expected VirtuFold client")
		}
	}
}
func (r *deviceResource) Schema(_ context.Context, _ resource.SchemaRequest, s *resource.SchemaResponse) {
	fields := map[string]rs.Attribute{"id": rs.StringAttribute{Computed: true, PlanModifiers: []planmodifier.String{stringplanmodifier.UseStateForUnknown()}}, "backend": rs.StringAttribute{Computed: true, PlanModifiers: []planmodifier.String{stringplanmodifier.UseStateForUnknown()}}}
	switch r.kind {
	case "disk":
		fields["disk_gib"] = rs.Int64Attribute{Required: true, Validators: []validator.Int64{int64validator.Between(1, 512)}, PlanModifiers: []planmodifier.Int64{int64planmodifier.RequiresReplace()}}
		fields["name"] = rs.StringAttribute{Computed: true, Description: "Owned storage name assigned by the backend. Changing disk capacity replaces and deletes the disk; use prevent_destroy for important data."}
	case "nic":
		fields["name"] = stringField("Unique independent NIC name.")
		fields["network_id"] = stringField("Backend connectivity identifier or subnet network_id.")
		fields["model"] = rs.StringAttribute{Optional: true, Computed: true, Default: stringdefault.StaticString("e1000e"), Validators: []validator.String{stringvalidator.OneOf("e1000e", "virtio-net-pci", "rtl8139")}, PlanModifiers: []planmodifier.String{stringplanmodifier.RequiresReplace()}}
		fields["mac"] = rs.StringAttribute{Computed: true}
	case "vm_power":
		fields["operation_id"] = rs.StringAttribute{Computed: true, Description: "Identity of the last successful managed power operation. Reference from guest_ready.power_operation_id to recheck after a power change."}
		fields["vm_id"] = stringField("Owned VM UUID.")
		fields["running"] = rs.BoolAttribute{Required: true, Description: "Desired power; deletion gracefully stops the VM without deleting it. Do not also set virtufold_vm.running for this VM."}
	default:
		fields["vm_id"] = stringField("Owned VM UUID; device changes require a stopped VM.")
		fields[r.deviceField()] = stringField("Independent device UUID.")
	}
	s.Schema = rs.Schema{Description: "Direct-QEMU " + r.kind + ". Device definitions replace; attachments detach without deleting their devices. Use references to order stopped VM creation, attachments, power and readiness.", Attributes: fields}
}
func (r *deviceResource) deviceField() string {
	if r.kind == "disk_attachment" {
		return "disk_id"
	}
	return "nic_id"
}
func deviceString(ctx context.Context, g getter, name string, d *diag.Diagnostics) string {
	var value types.String
	d.Append(g.GetAttribute(ctx, path.Root(name), &value)...)
	return value.ValueString()
}

type deviceHost struct {
	Direct                                        *bool
	Machines, IndependentDisks, NetworkInterfaces []map[string]any
}

func (r *deviceResource) host(ctx context.Context, g getter, d *diag.Diagnostics) *deviceHost {
	var host deviceHost
	if err := r.c.call(ctx, "GET", "/api/host/inventory", nil, &host); err != nil {
		d.AddError("Cannot inspect host; state retained", err.Error())
		return nil
	}
	if host.Direct == nil || !*host.Direct {
		d.AddError("Backend unavailable; state retained", "These resources require their original direct-QEMU host; do not reuse state across backends")
		return nil
	}
	if g != nil && deviceString(ctx, g, "backend", d) != "direct-qemu" {
		d.AddError("Backend changed; state retained", "Reopen the original backend")
		return nil
	}
	return &host
}
func findDevice(rows []map[string]any, id string) (map[string]any, error) {
	if rows == nil {
		return nil, fmt.Errorf("inventory section is missing; state retained")
	}
	for _, row := range rows {
		if row["id"] == id {
			if row["managed"] == false || row["error"] != nil || row["state"] == "unknown" {
				return nil, fmt.Errorf("ownership or state is unresolved; state retained")
			}
			return row, nil
		}
	}
	return nil, nil
}
func (r *deviceResource) record(host *deviceHost, id string) (map[string]any, error) {
	if r.kind == "disk" {
		return findDevice(host.IndependentDisks, id)
	}
	if r.kind == "nic" {
		return findDevice(host.NetworkInterfaces, id)
	}
	return findVM(host, id)
}
func findVM(host *deviceHost, id string) (map[string]any, error) {
	row, err := findDevice(host.Machines, id)
	if err != nil || row == nil {
		return row, err
	}
	if row["state"] != "running" && row["state"] != "shut off" {
		return nil, fmt.Errorf("VM power state is unresolved; state retained")
	}
	return row, nil
}
func (r *deviceResource) attached(vm map[string]any, id string) (bool, error) {
	hardware, ok := vm["hardware"].(map[string]any)
	if !ok {
		return false, fmt.Errorf("VM hardware is missing; state retained")
	}
	key := "nics"
	if r.kind == "disk_attachment" {
		key = "externalDisks"
	}
	values, ok := hardware[key].([]any)
	if !ok {
		return false, fmt.Errorf("VM device inventory is incomplete; state retained")
	}
	for _, value := range values {
		if key == "externalDisks" {
			if value == id {
				return true, nil
			}
		} else {
			nic, _ := value.(map[string]any)
			if nic["resourceId"] == id {
				return true, nil
			}
		}
	}
	return false, nil
}
func (r *deviceResource) sync(ctx context.Context, state *tfsdk.State, row map[string]any, d *diag.Diagnostics) {
	fields := map[string]string{"name": "name"}
	if r.kind == "disk" {
		fields["size"] = "disk_gib"
	} else {
		fields["model"] = "model"
		fields["network"] = "network_id"
		fields["mac"] = "mac"
	}
	for source, target := range fields {
		value, ok := row[source]
		if !ok {
			d.AddError("Incomplete device inventory", "Missing "+source+"; state retained")
			continue
		}
		if number, ok := value.(float64); ok {
			value = int64(number)
		}
		d.Append(state.SetAttribute(ctx, path.Root(target), value)...)
	}
}
func (r *deviceResource) attachmentDevice(ctx context.Context, host *deviceHost, g getter, d *diag.Diagnostics) map[string]any {
	field := r.deviceField()
	id := deviceString(ctx, g, field, d)
	if !uuid.MatchString(id) {
		d.AddError("Invalid identity", "Expected device UUID")
		return nil
	}
	rows := host.NetworkInterfaces
	if field == "disk_id" {
		rows = host.IndependentDisks
	}
	row, err := findDevice(rows, id)
	if err != nil {
		d.AddError("Cannot inspect device", err.Error())
	}
	return row
}
func (r *deviceResource) Create(ctx context.Context, q resource.CreateRequest, s *resource.CreateResponse) {
	r.c.deviceChanges.Lock()
	defer r.c.deviceChanges.Unlock()
	host := r.host(ctx, nil, &s.Diagnostics)
	if host == nil {
		return
	}
	var row map[string]any
	id := ""
	if r.kind == "disk" || r.kind == "nic" {
		data := map[string]any{}
		if r.kind == "disk" {
			var size types.Int64
			s.Diagnostics.Append(q.Plan.GetAttribute(ctx, path.Root("disk_gib"), &size)...)
			data["size"] = size.ValueInt64()
		} else {
			for key, target := range map[string]string{"name": "name", "model": "model", "network_id": "network"} {
				data[target] = deviceString(ctx, q.Plan, key, &s.Diagnostics)
			}
		}
		if s.Diagnostics.HasError() {
			return
		}
		if err := r.c.call(ctx, "POST", "/api/host/"+r.kind, data, &row); err != nil {
			s.Diagnostics.AddError("Device create failed", err.Error()+". Inspect inventory before retrying an uncertain create.")
			return
		}
		id, _ = row["id"].(string)
		if !uuid.MatchString(id) {
			s.Diagnostics.AddError("Invalid identity", "Service did not return a device UUID")
			return
		}
	} else {
		vmID := deviceString(ctx, q.Plan, "vm_id", &s.Diagnostics)
		if !uuid.MatchString(vmID) {
			s.Diagnostics.AddError("Invalid identity", "Expected VM UUID")
			return
		}
		vm, err := findVM(host, vmID)
		if err != nil || vm == nil {
			s.Diagnostics.AddError("Cannot inspect VM", fmt.Sprint(err, "; choose an existing owned VM"))
			return
		}
		id = vmID
		if r.kind == "vm_power" {
			var running types.Bool
			s.Diagnostics.Append(q.Plan.GetAttribute(ctx, path.Root("running"), &running)...)
			if s.Diagnostics.HasError() {
				return
			}
			if (vm["state"] == "running") != running.ValueBool() {
				if err := r.c.power(ctx, vmID, running.ValueBool()); err != nil {
					s.Diagnostics.AddError("Power change failed; VM retained", err.Error())
					return
				}
			}
		} else {
			device := r.attachmentDevice(ctx, host, q.Plan, &s.Diagnostics)
			if device == nil {
				if !s.Diagnostics.HasError() {
					s.Diagnostics.AddError("Device missing", "Choose an existing owned device")
				}
				return
			}
			deviceID := device["id"].(string)
			id += "/" + deviceID
			attached, err := r.attached(vm, deviceID)
			if err != nil {
				s.Diagnostics.AddError("Cannot inspect attachment", err.Error())
				return
			}
			if !attached {
				if vm["state"] != "shut off" {
					s.Diagnostics.AddError("VM must be stopped", "Stop the VM before attaching devices; use virtufold_vm_power after attachments to start a new VM")
					return
				}
				route := "attach-nic"
				data := map[string]any{"id": vmID, "nicId": deviceID}
				if r.kind == "disk_attachment" {
					route = "attach"
					data = map[string]any{"id": vmID, "name": device["name"]}
				}
				if err := r.c.call(ctx, "POST", "/api/host/"+route, data, nil); err != nil {
					s.Diagnostics.AddError("Attachment failed; device retained", err.Error())
					return
				}
			}
		}
	}
	s.State.Raw = q.Plan.Raw
	s.State.Schema = q.Plan.Schema
	s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("id"), id)...)
	s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("backend"), "direct-qemu")...)
	if r.kind == "vm_power" {
		s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("operation_id"), rand.Text())...)
	}
	if row != nil {
		r.sync(ctx, &s.State, row, &s.Diagnostics)
	}
}
func (r *deviceResource) Read(ctx context.Context, q resource.ReadRequest, s *resource.ReadResponse) {
	host := r.host(ctx, q.State, &s.Diagnostics)
	if host == nil {
		return
	}
	key := "id"
	if r.kind != "disk" && r.kind != "nic" {
		key = "vm_id"
	}
	id := deviceString(ctx, q.State, key, &s.Diagnostics)
	if !uuid.MatchString(id) {
		s.Diagnostics.AddError("Invalid identity", "Expected resource UUID")
		return
	}
	row, err := r.record(host, id)
	if err != nil {
		s.Diagnostics.AddError("Read failed", err.Error())
		return
	}
	if row == nil {
		s.State.RemoveResource(ctx)
		return
	}
	if r.kind == "disk" || r.kind == "nic" {
		r.sync(ctx, &s.State, row, &s.Diagnostics)
	} else if r.kind == "vm_power" {
		if row["state"] != "running" && row["state"] != "shut off" {
			s.Diagnostics.AddError("Power unresolved", "Wait for the VM power transition; state retained")
			return
		}
		s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("running"), row["state"] == "running")...)
	} else {
		attached, err := r.attached(row, deviceString(ctx, q.State, r.deviceField(), &s.Diagnostics))
		if err != nil {
			s.Diagnostics.AddError("Cannot inspect attachment", err.Error())
			return
		}
		if !attached {
			s.State.RemoveResource(ctx)
		}
	}
}
func (r *deviceResource) Update(ctx context.Context, q resource.UpdateRequest, s *resource.UpdateResponse) {
	r.c.deviceChanges.Lock()
	defer r.c.deviceChanges.Unlock()
	if r.kind != "vm_power" {
		s.Diagnostics.AddError("Replacement required", "Device definition changes require replacement")
		return
	}
	read := resource.ReadResponse{State: q.State}
	r.Read(ctx, resource.ReadRequest{State: q.State}, &read)
	s.Diagnostics.Append(read.Diagnostics...)
	if s.Diagnostics.HasError() {
		return
	}
	if read.State.Raw.IsNull() {
		s.Diagnostics.AddError("VM disappeared", "Create a fresh plan")
		return
	}
	var running types.Bool
	s.Diagnostics.Append(q.Plan.GetAttribute(ctx, path.Root("running"), &running)...)
	if s.Diagnostics.HasError() {
		return
	}
	if err := r.c.power(ctx, deviceString(ctx, q.State, "vm_id", &s.Diagnostics), running.ValueBool()); err != nil {
		s.Diagnostics.AddError("Power change failed; state retained", err.Error())
		return
	}
	s.State.Raw = q.Plan.Raw
	s.State.Schema = q.Plan.Schema
	s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("operation_id"), rand.Text())...)
}
func (r *deviceResource) Delete(ctx context.Context, q resource.DeleteRequest, s *resource.DeleteResponse) {
	r.c.deviceChanges.Lock()
	defer r.c.deviceChanges.Unlock()
	read := resource.ReadResponse{State: q.State}
	r.Read(ctx, resource.ReadRequest{State: q.State}, &read)
	s.Diagnostics.Append(read.Diagnostics...)
	if s.Diagnostics.HasError() || read.State.Raw.IsNull() {
		return
	}
	route := ""
	data := map[string]any{}
	if r.kind == "vm_power" {
		var running types.Bool
		s.Diagnostics.Append(read.State.GetAttribute(ctx, path.Root("running"), &running)...)
		if running.ValueBool() {
			if err := r.c.power(ctx, deviceString(ctx, q.State, "vm_id", &s.Diagnostics), false); err != nil {
				s.Diagnostics.AddError("Shutdown failed; VM retained", err.Error())
			}
		}
		return
	}
	if r.kind == "disk" {
		route = "remove-disk"
		data["name"] = deviceString(ctx, read.State, "name", &s.Diagnostics)
	} else if r.kind == "nic" {
		route = "remove-nic"
		data["nicId"] = deviceString(ctx, q.State, "id", &s.Diagnostics)
	} else {
		host := r.host(ctx, q.State, &s.Diagnostics)
		if host == nil {
			return
		}
		vmID := deviceString(ctx, q.State, "vm_id", &s.Diagnostics)
		vm, err := findVM(host, vmID)
		if err != nil || vm == nil {
			s.Diagnostics.AddError("Cannot inspect VM", "Inspect inventory before retrying detach")
			return
		}
		if vm["state"] != "shut off" {
			s.Diagnostics.AddError("VM must be stopped", "Stop the VM before detaching; state and device retained")
			return
		}
		device := r.attachmentDevice(ctx, host, q.State, &s.Diagnostics)
		if device == nil {
			if !s.Diagnostics.HasError() {
				s.Diagnostics.AddError("Device missing; state retained", "Resolve the VM's stale attachment in the portal")
			}
			return
		}
		data["id"] = vmID
		route = "detach-nic"
		data["nicId"] = device["id"]
		if r.kind == "disk_attachment" {
			route = "detach"
			delete(data, "nicId")
			data["name"] = device["name"]
		}
	}
	if s.Diagnostics.HasError() {
		return
	}
	if err := r.c.call(ctx, "POST", "/api/host/"+route, data, nil); err != nil {
		s.Diagnostics.AddError("Device operation failed; state retained", err.Error())
	}
}
