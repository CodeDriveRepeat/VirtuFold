package main

import (
	"context"
	"fmt"
	"github.com/hashicorp/terraform-plugin-framework/attr"
	"github.com/hashicorp/terraform-plugin-framework/path"
	"github.com/hashicorp/terraform-plugin-framework/resource"
	rs "github.com/hashicorp/terraform-plugin-framework/resource/schema"
	"github.com/hashicorp/terraform-plugin-framework/tfsdk"
	"github.com/hashicorp/terraform-plugin-framework/types"
	"github.com/hashicorp/terraform-plugin-go/tftypes"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

func TestClientTrustBoundary(t *testing.T) {
	token := strings.Repeat("a", 64)
	for _, endpoint := range []string{"https://127.0.0.1:1422", "http://example.com:1422", "http://127.0.0.1:1422/path", "http://user@127.0.0.1:1422", "http://127.0.0.1:1422?token=x"} {
		if _, e := newClient(endpoint, token); e == nil {
			t.Fatal("accepted", endpoint)
		}
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Origin") != "http://"+r.Host || r.Header.Get("X-VirtuFold-Key") != token || r.Header.Get("X-VirtuFold-Token") != token {
			t.Error("missing local owner headers")
		}
		if r.URL.Path == "/redirect" {
			http.Redirect(w, r, "http://example.com", 302)
			return
		}
		w.WriteHeader(403)
		_, _ = w.Write([]byte(`{"error":"` + token + ` denied"}`))
	}))
	defer server.Close()
	c, e := newClient(server.URL, token)
	if e != nil {
		t.Fatal(e)
	}
	e = c.call(context.Background(), "POST", "/test", map[string]string{"name": "example"}, nil)
	if e == nil || strings.Contains(e.Error(), token) || !strings.Contains(e.Error(), "[redacted]") {
		t.Fatal("unsafe error", e)
	}
	if e = c.call(context.Background(), "GET", "/redirect", nil, nil); e == nil {
		t.Fatal("redirect accepted")
	}
}

func TestBackendChangeRetainsStateAndBlocksDelete(t *testing.T) {
	ctx := context.Background()
	posts := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == "POST" {
			posts++
		}
		_, _ = w.Write([]byte(`{"direct":false,"vnets":[]}`))
	}))
	defer server.Close()
	c, e := newClient(server.URL, strings.Repeat("a", 64))
	if e != nil {
		t.Fatal(e)
	}
	r := &vfResource{kind: "vnet", c: c}
	var schema resource.SchemaResponse
	r.Schema(ctx, resource.SchemaRequest{}, &schema)
	state := tfsdk.State{Schema: schema.Schema}
	values := map[string]attr.Value{"id": types.StringValue("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"), "name": types.StringValue("Lab"), "cidr": types.StringValue("10.70.0.0/16"), "backend": types.StringValue("direct-qemu")}
	kinds := map[string]attr.Type{}
	for key := range values {
		kinds[key] = types.StringType
	}
	if d := state.Set(ctx, types.ObjectValueMust(kinds, values)); d.HasError() {
		t.Fatal(d)
	}
	read := resource.ReadResponse{State: state}
	r.Read(ctx, resource.ReadRequest{State: state}, &read)
	if !read.Diagnostics.HasError() || read.State.Raw.IsNull() {
		t.Fatal("backend change discarded state", read.Diagnostics)
	}
	var deleted resource.DeleteResponse
	r.Delete(ctx, resource.DeleteRequest{State: state}, &deleted)
	if !deleted.Diagnostics.HasError() || posts != 0 {
		t.Fatal("backend change allowed deletion", deleted.Diagnostics, posts)
	}
}

func TestLibvirtReadResolvesObservedInterfaceToNetworkUUID(t *testing.T) {
	ctx := context.Background()
	id := "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
	network := "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"machines":[{"id":"` + id + `","name":"Guest","managed":true,"cpu":3,"ram":2048,"state":"shut off","networks":["actual-network"]}],"networks":[{"id":"` + network + `","name":"actual-network"}]}`))
	}))
	defer server.Close()
	c, e := newClient(server.URL, strings.Repeat("a", 64))
	if e != nil {
		t.Fatal(e)
	}
	r := &vfResource{kind: "vm", c: c}
	var schema resource.SchemaResponse
	r.Schema(ctx, resource.SchemaRequest{}, &schema)
	state := tfsdk.State{Schema: schema.Schema}
	values := map[string]attr.Value{"id": types.StringValue(id), "backend": types.StringValue("libvirt"), "name": types.StringValue("Guest"), "cpu": types.Int64Value(2), "ram_mib": types.Int64Value(2048), "disk_gib": types.Int64Value(16), "iso": types.StringValue("/test/install.iso"), "network_id": types.StringValue(network), "accelerator": types.StringValue("tcg"), "power_state": types.StringValue("shut off")}
	for _, name := range []string{"image_url", "image_sha256", "ipv4_address"} {
		values[name] = types.StringNull()
	}
	values["running"] = types.BoolValue(false)
	values["cloud_init"] = types.ObjectNull(map[string]attr.Type{"hostname": types.StringType, "username": types.StringType, "ssh_public_key": types.StringType, "packages": types.ListType{ElemType: types.StringType}, "commands": types.ListType{ElemType: types.StringType}, "files": types.MapType{ElemType: types.StringType}})
	kinds := map[string]attr.Type{}
	for key, value := range values {
		kinds[key] = value.Type(ctx)
	}
	if d := state.Set(ctx, types.ObjectValueMust(kinds, values)); d.HasError() {
		t.Fatal(d)
	}
	read := resource.ReadResponse{State: state}
	r.Read(ctx, resource.ReadRequest{State: state}, &read)
	if read.Diagnostics.HasError() {
		t.Fatal(read.Diagnostics)
	}
	var actual types.String
	read.State.GetAttribute(ctx, path.Root("network_id"), &actual)
	if actual.ValueString() != network {
		t.Fatal("network mapping changed", actual)
	}
	var cpu types.Int64
	read.State.GetAttribute(ctx, path.Root("cpu"), &cpu)
	if cpu.ValueInt64() != 3 {
		t.Fatal("CPU drift was not observed", cpu)
	}
}

func TestRetryUsesSameIdentityOnlyAfterReplayAdvertisement(t *testing.T) {
	for _, failure := range []string{"connection", "body"} {
		for _, advertised := range []bool{false, true} {
			t.Run(failure+fmt.Sprint(advertised), func(t *testing.T) {
				calls := 0
				var mu sync.Mutex
				key := ""
				server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					if r.Method == "GET" {
						if advertised {
							w.Header().Set("X-VirtuFold-Replay", "native-resources-v1")
						}
						fmt.Fprint(w, `{}`)
						return
					}
					mu.Lock()
					defer mu.Unlock()
					calls++
					current := r.Header.Get("X-VirtuFold-Request")
					if !uuid.MatchString(current) {
						t.Error("missing request identity")
					}
					if key != "" && key != current {
						t.Error("retry used new identity")
					}
					key = current
					if calls == 1 {
						if failure == "body" {
							w.Header().Set("Content-Length", "128")
							fmt.Fprint(w, "{")
							return
						}
						connection, _, err := w.(http.Hijacker).Hijack()
						if err != nil {
							t.Error(err)
							return
						}
						connection.Close()
						return
					}
					fmt.Fprint(w, `{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"}`)
				}))
				defer server.Close()
				c, _ := newClient(server.URL, strings.Repeat("a", 64))
				_ = c.call(context.Background(), "GET", "/api/host/inventory", nil, nil)
				err := c.call(context.Background(), "POST", "/api/host/vnet", map[string]string{"name": "Lab"}, nil)
				mu.Lock()
				defer mu.Unlock()
				if advertised && (err != nil || calls != 2) {
					t.Fatal("safe replay failed", err, calls)
				}
				if !advertised && (err == nil || calls != 1) {
					t.Fatal("unadvertised mutation retried", err, calls)
				}
			})
		}

	}
}

func TestDeleteAlreadyAbsentResourceDoesNotMutate(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" {
			t.Fatal("delete issued for absent resource")
		}
		fmt.Fprint(w, `{"direct":true,"vnets":[]}`)
	}))
	defer server.Close()
	c, _ := newClient(server.URL, strings.Repeat("a", 64))
	r := &vfResource{kind: "vnet", c: c}
	var schema resource.SchemaResponse
	r.Schema(context.Background(), resource.SchemaRequest{}, &schema)
	state := testState(t, schema.Schema, map[string]attr.Value{"id": types.StringValue("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"), "backend": types.StringValue("direct-qemu")})
	var result resource.DeleteResponse
	r.Delete(context.Background(), resource.DeleteRequest{State: state}, &result)
	if result.Diagnostics.HasError() {
		t.Fatal(result.Diagnostics)
	}
}

func testState(t *testing.T, schema rs.Schema, values map[string]attr.Value) tfsdk.State {
	t.Helper()
	ctx := context.Background()
	kinds := schema.Type().(types.ObjectType).AttrTypes
	all := map[string]attr.Value{}
	for name, kind := range kinds {
		value, err := kind.ValueFromTerraform(ctx, tftypes.NewValue(kind.TerraformType(ctx), nil))
		if err != nil {
			t.Fatal(err)
		}
		all[name] = value
	}
	for name, value := range values {
		all[name] = value
	}
	state := tfsdk.State{Schema: schema}
	if diagnostics := state.Set(ctx, types.ObjectValueMust(kinds, all)); diagnostics.HasError() {
		t.Fatal(diagnostics)
	}
	return state
}
