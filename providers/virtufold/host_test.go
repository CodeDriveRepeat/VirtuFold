package main

import (
	"context"
	"github.com/hashicorp/terraform-plugin-framework/attr"
	"github.com/hashicorp/terraform-plugin-framework/datasource"
	"github.com/hashicorp/terraform-plugin-framework/tfsdk"
	"github.com/hashicorp/terraform-plugin-framework/types"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHostPreflightFailsClosed(t *testing.T) {
	ctx := context.Background()
	for _, response := range []string{`{"ready":false,"problems":["Insufficient memory after reserve"]}`, `{"ready":true}`, `{}`} {
		requests := 0
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			requests++
			if r.URL.Path != "/api/host/preflight" || r.Method != "POST" {
				t.Error("unexpected mutation", r.Method, r.URL.Path)
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(response))
		}))
		c, err := newClient(server.URL, strings.Repeat("a", 64))
		if err != nil {
			t.Fatal(err)
		}
		source := &hostSource{c: c}
		var schema datasource.SchemaResponse
		source.Schema(ctx, datasource.SchemaRequest{}, &schema)
		vm := types.ObjectValueMust(map[string]attr.Type{"name": types.StringType, "cpu": types.Int64Type, "ram_mib": types.Int64Type, "disk_gib": types.Int64Type}, map[string]attr.Value{"name": types.StringValue("web"), "cpu": types.Int64Value(1), "ram_mib": types.Int64Value(1024), "disk_gib": types.Int64Value(16)})
		state := tfsdk.State{Schema: schema.Schema}
		d := state.Set(ctx, types.ObjectValueMust(map[string]attr.Type{"vms": types.ListType{ElemType: vm.Type(ctx)}, "ready": types.BoolType}, map[string]attr.Value{"vms": types.ListValueMust(vm.Type(ctx), []attr.Value{vm}), "ready": types.BoolUnknown()}))
		if d.HasError() {
			t.Fatal(d)
		}
		result := datasource.ReadResponse{State: tfsdk.State{Schema: schema.Schema}}
		source.Read(ctx, datasource.ReadRequest{Config: tfsdk.Config{Raw: state.Raw, Schema: schema.Schema}}, &result)
		if result.Diagnostics.HasError() != (response != `{"ready":true}`) {
			t.Fatal("unexpected readiness result", result.Diagnostics)
		}
		if requests != 1 {
			t.Fatal("expected one preflight only", requests)
		}
		server.Close()
	}
}
