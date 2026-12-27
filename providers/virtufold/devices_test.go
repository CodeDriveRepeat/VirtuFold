package main

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/hashicorp/terraform-plugin-framework/attr"
	"github.com/hashicorp/terraform-plugin-framework/path"
	"github.com/hashicorp/terraform-plugin-framework/resource"
	"github.com/hashicorp/terraform-plugin-framework/tfsdk"
	"github.com/hashicorp/terraform-plugin-framework/types"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

const deviceVM = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const dataDisk = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const dataNic = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"

func TestIndependentDeviceAndAttachmentLifecycle(t *testing.T) {
	ctx := context.Background()
	for _, kind := range []string{"disk", "nic", "disk_attachment", "nic_attachment", "vm_power"} {
		t.Run(kind, func(t *testing.T) {
			disk := map[string]any{"id": dataDisk, "name": "virtufold-data-" + dataDisk + ".qcow2", "size": float64(1), "managed": true}
			nic := map[string]any{"id": dataNic, "name": "Extra", "model": "e1000e", "network": "Offline", "mac": "52:54:00:12:34:56"}
			hardware := map[string]any{"externalDisks": []any{}, "nics": []any{}}
			vm := map[string]any{"id": deviceVM, "state": "shut off", "managed": true, "hardware": hardware}
			disks, nics := []map[string]any{disk}, []map[string]any{nic}
			posts := []string{}
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
				if q.Method == "GET" {
					if q.URL.Path == "/api/persistent-vms" {
						json.NewEncoder(w).Encode([]map[string]any{vm})
						return
					}
					json.NewEncoder(w).Encode(map[string]any{"direct": true, "machines": []map[string]any{vm}, "independentDisks": disks, "networkInterfaces": nics})
					return
				}
				posts = append(posts, q.URL.Path)
				switch q.URL.Path {
				case "/api/host/disk":
					json.NewEncoder(w).Encode(disk)
					return
				case "/api/host/nic":
					json.NewEncoder(w).Encode(nic)
					return
				case "/api/host/attach":
					hardware["externalDisks"] = []any{dataDisk}
				case "/api/host/detach":
					hardware["externalDisks"] = []any{}
				case "/api/host/attach-nic":
					hardware["nics"] = []any{map[string]any{"resourceId": dataNic}}
				case "/api/host/detach-nic":
					hardware["nics"] = []any{}
				case "/api/host/remove-disk":
					disks = []map[string]any{}
				case "/api/host/remove-nic":
					nics = []map[string]any{}
				case "/api/persistent-vms/" + deviceVM + "/start":
					vm["state"] = "running"
				case "/api/persistent-vms/" + deviceVM + "/shutdown":
					vm["state"] = "shut off"
				default:
					t.Error("unexpected mutation", q.URL.Path)
				}
				fmt.Fprint(w, `{"accepted":true}`)
			}))
			defer server.Close()
			c, _ := newClient(server.URL, strings.Repeat("a", 64))
			r := &deviceResource{kind: kind, c: c}
			var schema resource.SchemaResponse
			r.Schema(ctx, resource.SchemaRequest{}, &schema)
			values := map[string]attr.Value{"id": types.StringUnknown(), "backend": types.StringUnknown()}
			switch kind {
			case "disk":
				values["disk_gib"] = types.Int64Value(1)
			case "nic":
				values["name"] = types.StringValue("Extra")
				values["network_id"] = types.StringValue("Offline")
				values["model"] = types.StringValue("e1000e")
			case "vm_power":
				values["vm_id"] = types.StringValue(deviceVM)
				values["running"] = types.BoolValue(true)
			default:
				values["vm_id"] = types.StringValue(deviceVM)
				value := dataNic
				if kind == "disk_attachment" {
					value = dataDisk
				}
				values[r.deviceField()] = types.StringValue(value)
			}
			planned := testState(t, schema.Schema, values)
			created := resource.CreateResponse{State: tfsdk.State{Schema: schema.Schema}}
			r.Create(ctx, resource.CreateRequest{Plan: tfsdk.Plan{Raw: planned.Raw, Schema: schema.Schema}}, &created)
			if created.Diagnostics.HasError() {
				t.Fatal(created.Diagnostics)
			}
			read := resource.ReadResponse{State: created.State}
			r.Read(ctx, resource.ReadRequest{State: created.State}, &read)
			if read.Diagnostics.HasError() || read.State.Raw.IsNull() {
				t.Fatal("resource lost during refresh", read.Diagnostics)
			}
			before := len(posts)
			r.Read(ctx, resource.ReadRequest{State: read.State}, &read)
			if len(posts) != before {
				t.Fatal("refresh mutated infrastructure")
			}
			if kind == "vm_power" {
				var previous types.String
				read.State.GetAttribute(ctx, path.Root("operation_id"), &previous)
				if previous.ValueString() == "" {
					t.Fatal("missing power operation identity")
				}
				plan := read.State
				plan.SetAttribute(ctx, path.Root("running"), false)
				plan.SetAttribute(ctx, path.Root("operation_id"), types.StringUnknown())
				updated := resource.UpdateResponse{State: read.State}
				r.Update(ctx, resource.UpdateRequest{State: read.State, Plan: tfsdk.Plan{Raw: plan.Raw, Schema: schema.Schema}}, &updated)
				if updated.Diagnostics.HasError() {
					t.Fatal(updated.Diagnostics)
				}
				var next types.String
				updated.State.GetAttribute(ctx, path.Root("operation_id"), &next)
				if next.ValueString() == "" || next.ValueString() == previous.ValueString() {
					t.Fatal("power change did not invalidate readiness trigger")
				}
				read.State = updated.State
			}
			var removed resource.DeleteResponse
			r.Delete(ctx, resource.DeleteRequest{State: read.State}, &removed)
			if removed.Diagnostics.HasError() {
				t.Fatal(removed.Diagnostics)
			}
			if strings.Contains(kind, "attachment") && len(disks) != 1 {
				t.Fatal("detach deleted disk")
			}
			if kind == "vm_power" && vm["state"] != "shut off" {
				t.Fatal("power resource delete did not gracefully stop")
			}
			if kind != "vm_power" {
				after := len(posts)
				r.Delete(ctx, resource.DeleteRequest{State: read.State}, &removed)
				if removed.Diagnostics.HasError() || len(posts) != after {
					t.Fatal("repeated delete was not a no-op", removed.Diagnostics)
				}
			}
		})
	}
}
func TestAttachmentFailsClosedForRunningOrIncompleteVM(t *testing.T) {
	ctx := context.Background()
	for _, hardware := range []any{nil, map[string]any{"externalDisks": []any{}}} {
		t.Run(fmt.Sprint(hardware), func(t *testing.T) {
			posts := 0
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
				if q.Method == "POST" {
					posts++
					t.Error("unsafe attachment mutation")
				}
				json.NewEncoder(w).Encode(map[string]any{"direct": true, "machines": []any{map[string]any{"id": deviceVM, "state": "running", "hardware": hardware}}, "independentDisks": []any{map[string]any{"id": dataDisk, "name": "owned"}}})
			}))
			defer server.Close()
			c, _ := newClient(server.URL, strings.Repeat("a", 64))
			r := &deviceResource{kind: "disk_attachment", c: c}
			var schema resource.SchemaResponse
			r.Schema(ctx, resource.SchemaRequest{}, &schema)
			state := testState(t, schema.Schema, map[string]attr.Value{"id": types.StringValue(deviceVM + "/" + dataDisk), "backend": types.StringValue("direct-qemu"), "vm_id": types.StringValue(deviceVM), "disk_id": types.StringValue(dataDisk)})
			result := resource.CreateResponse{State: tfsdk.State{Schema: schema.Schema}}
			r.Create(ctx, resource.CreateRequest{Plan: tfsdk.Plan{Raw: state.Raw, Schema: schema.Schema}}, &result)
			if !result.Diagnostics.HasError() || posts != 0 {
				t.Fatal("unsafe create accepted", result.Diagnostics)
			}
			if hardware == nil {
				read := resource.ReadResponse{State: state}
				r.Read(ctx, resource.ReadRequest{State: state}, &read)
				if !read.Diagnostics.HasError() || read.State.Raw.IsNull() {
					t.Fatal("incomplete inventory discarded attachment state", read.Diagnostics)
				}
			}
		})
	}
}
func TestDeviceBackendMismatchRetainsStateAndBlocksDelete(t *testing.T) {
	ctx := context.Background()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		if q.Method != "GET" {
			t.Error("mutated a different backend")
		}
		fmt.Fprint(w, `{"direct":false}`)
	}))
	defer server.Close()
	c, _ := newClient(server.URL, strings.Repeat("a", 64))
	r := &deviceResource{kind: "disk", c: c}
	var schema resource.SchemaResponse
	r.Schema(ctx, resource.SchemaRequest{}, &schema)
	state := testState(t, schema.Schema, map[string]attr.Value{"id": types.StringValue(dataDisk), "backend": types.StringValue("direct-qemu"), "name": types.StringValue("owned"), "disk_gib": types.Int64Value(1)})
	read := resource.ReadResponse{State: state}
	r.Read(ctx, resource.ReadRequest{State: state}, &read)
	if !read.Diagnostics.HasError() || read.State.Raw.IsNull() {
		t.Fatal("backend change discarded state")
	}
	var deleted resource.DeleteResponse
	r.Delete(ctx, resource.DeleteRequest{State: state}, &deleted)
	if !deleted.Diagnostics.HasError() {
		t.Fatal("backend change permitted deletion")
	}
	var id types.String
	read.State.GetAttribute(ctx, path.Root("id"), &id)
	if id.ValueString() != dataDisk {
		t.Fatal("identity changed")
	}
}
