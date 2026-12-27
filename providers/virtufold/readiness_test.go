package main

import (
	"context"
	"fmt"

	"github.com/hashicorp/terraform-plugin-framework/attr"
	"github.com/hashicorp/terraform-plugin-framework/resource"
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
