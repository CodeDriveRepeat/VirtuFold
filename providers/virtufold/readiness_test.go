package main

import (
	"context"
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

func TestReadinessRefreshAndDeleteNeverWaitForOfflineGuest(t *testing.T) {
	ctx := context.Background()
	id := "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
	present := true
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/host/inventory" || r.Method != "GET" {
			t.Error("readiness refresh invoked guest", r.Method, r.URL.Path)
		}
		if present {
			fmt.Fprintf(w, `{"direct":true,"machines":[{"id":%q,"state":"shut off","managed":true}]}`, id)
		} else {
			fmt.Fprint(w, `{"direct":true,"machines":[]}`)
		}
	}))
	defer server.Close()
	c, _ := newClient(server.URL, strings.Repeat("a", 64))
	r := &readinessResource{c: c}
	var schema resource.SchemaResponse
	r.Schema(ctx, resource.SchemaRequest{}, &schema)
	state := testState(t, schema.Schema, map[string]attr.Value{"id": types.StringValue(id), "vm_id": types.StringValue(id), "backend": types.StringValue("direct-qemu"), "ready": types.BoolValue(true)})
	result := resource.ReadResponse{State: state}
	r.Read(ctx, resource.ReadRequest{State: state}, &result)
	if result.Diagnostics.HasError() || result.State.Raw.IsNull() {
		t.Fatal("offline guest blocked refresh", result.Diagnostics)
	}
	var deleted resource.DeleteResponse
	r.Delete(ctx, resource.DeleteRequest{State: state}, &deleted)
	if deleted.Diagnostics.HasError() {
		t.Fatal(deleted.Diagnostics)
	}
	present = false
	r.Read(ctx, resource.ReadRequest{State: state}, &result)
	if !result.State.Raw.IsNull() {
		t.Fatal("missing guest gate retained")
	}
}

func TestDisabledReadinessRequiresStoppedGuestAndNeverClaimsReady(t *testing.T) {
	ctx := context.Background()
	for _, power := range []string{"shut off", "running", "unknown"} {
		t.Run(power, func(t *testing.T) {
			posts := 0
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
				if q.Method == "POST" {
					posts++
				}
				fmt.Fprintf(w, `{"direct":true,"machines":[{"id":%q,"state":%q,"managed":true}]}`, deviceVM, power)
			}))
			defer server.Close()
			c, _ := newClient(server.URL, strings.Repeat("a", 64))
			r := &readinessResource{c: c}
			var schema resource.SchemaResponse
			r.Schema(ctx, resource.SchemaRequest{}, &schema)
			state := testState(t, schema.Schema, map[string]attr.Value{"vm_id": types.StringValue(deviceVM), "enabled": types.BoolValue(false)})
			result := resource.CreateResponse{State: tfsdk.State{Schema: schema.Schema}}
			r.Create(ctx, resource.CreateRequest{Plan: tfsdk.Plan{Raw: state.Raw, Schema: schema.Schema}}, &result)
			if result.Diagnostics.HasError() != (power != "shut off") || posts != 0 {
				t.Fatal("unsafe disabled check", result.Diagnostics, posts)
			}
			if power == "shut off" {
				var ready types.Bool
				result.State.GetAttribute(ctx, path.Root("ready"), &ready)
				if ready.IsNull() || ready.ValueBool() {
					t.Fatal("disabled check claimed ready")
				}
			}
		})
	}
}
