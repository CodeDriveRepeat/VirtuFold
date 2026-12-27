package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/hashicorp/terraform-plugin-framework-validators/int64validator"
	"github.com/hashicorp/terraform-plugin-framework-validators/stringvalidator"
	"github.com/hashicorp/terraform-plugin-framework/datasource"
	"github.com/hashicorp/terraform-plugin-framework/diag"
	"github.com/hashicorp/terraform-plugin-framework/path"
	"github.com/hashicorp/terraform-plugin-framework/provider"
	ps "github.com/hashicorp/terraform-plugin-framework/provider/schema"
	"github.com/hashicorp/terraform-plugin-framework/providerserver"
	"github.com/hashicorp/terraform-plugin-framework/resource"
	rs "github.com/hashicorp/terraform-plugin-framework/resource/schema"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/int64planmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/planmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/stringdefault"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/stringplanmodifier"
	"github.com/hashicorp/terraform-plugin-framework/schema/validator"
	"github.com/hashicorp/terraform-plugin-framework/types"
)

const address = "registry.opentofu.org/codedriverepeat/virtufold"

var uuid = regexp.MustCompile(`^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$`)

type client struct {
	endpoint, token string
	http            *http.Client
	replay          atomic.Bool
	deviceChanges   sync.Mutex
}

func newClient(endpoint, token string) (*client, error) {
	u, e := url.Parse(endpoint)
	if e != nil || u.Scheme != "http" || u.Hostname() != "127.0.0.1" || u.Port() == "" || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || u.User != nil {
		return nil, fmt.Errorf("VIRTUFOLD_ENDPOINT must be http://127.0.0.1:PORT")
	}
	if !regexp.MustCompile(`^[a-f0-9]{64}$`).MatchString(token) {
		return nil, fmt.Errorf("Open the VirtuFold terminal to provide an owner session")
	}
	return &client{endpoint: endpoint, token: token, http: &http.Client{Timeout: 30 * time.Minute, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return fmt.Errorf("redirects are not allowed") }}}, nil
}
func (c *client) call(ctx context.Context, method, route string, data any, out any) error {
	var input io.Reader
	if data != nil {
		b, e := json.Marshal(data)
		if e != nil {
			return e
		}
		input = strings.NewReader(string(b))
	}
	req, e := http.NewRequestWithContext(ctx, method, c.endpoint+route, input)
	if e != nil {
		return e
	}
	req.Header.Set("Origin", c.endpoint)
	req.Header.Set("X-VirtuFold-Key", c.token)
	req.Header.Set("X-VirtuFold-Token", c.token)
	req.Header.Set("Content-Type", "application/json")
	replayable := method == "POST" && regexp.MustCompile(`^/api/(persistent-vms(?:/cloud|/[a-f0-9-]{36}/(?:start|shutdown|remove))?|host/(?:vnet|subnet|remove-vnet|remove-subnet|disk|remove-disk|nic|remove-nic|attach|detach|attach-nic|detach-nic))$`).MatchString(route)
	if replayable {
		var key [16]byte
		if _, err := rand.Read(key[:]); err != nil {
			return err
		}
		req.Header.Set("X-VirtuFold-Request", fmt.Sprintf("%x-%x-%x-%x-%x", key[:4], key[4:6], key[6:8], key[8:10], key[10:]))
	}
	var response *http.Response
	var b []byte
	for attempt := 0; attempt < 2; attempt++ {
		request := req.Clone(ctx)
		if req.GetBody != nil {
			request.Body, e = req.GetBody()
			if e != nil {
				return e
			}
		}
		response, e = c.http.Do(request)
		if e == nil {
			if response.Header.Get("X-VirtuFold-Replay") == "native-resources-v1" {
				c.replay.Store(true)
			}
			b, e = io.ReadAll(io.LimitReader(response.Body, 8*1024*1024+1))
			response.Body.Close()
		}
		if e == nil {
			break
		}
		if attempt != 0 || !replayable || !c.replay.Load() || ctx.Err() != nil {
			return fmt.Errorf("VirtuFold request failed; refresh inventory before retrying a create: %w", e)
		}
	}

	if len(b) > 8*1024*1024 {
		return fmt.Errorf("inventory response too large")
	}
	if response.StatusCode != 200 {
		var failure struct{ Error string }
		_ = json.Unmarshal(b, &failure)
		return fmt.Errorf("VirtuFold %d: %s", response.StatusCode, strings.ReplaceAll(failure.Error, c.token, "[redacted]"))
	}
	if out != nil {
		return json.Unmarshal(b, out)
	}
	return nil
}

type vfProvider struct{}

func (*vfProvider) Metadata(_ context.Context, _ provider.MetadataRequest, r *provider.MetadataResponse) {
	r.TypeName = "virtufold"
	r.Version = "0.5.0"
}
func (*vfProvider) Schema(_ context.Context, _ provider.SchemaRequest, r *provider.SchemaResponse) {
	r.Schema = ps.Schema{Description: "Local VirtuFold resources. Connection credentials are inherited from the owner-only terminal environment.", Attributes: map[string]ps.Attribute{}}
}
func (*vfProvider) Configure(_ context.Context, _ provider.ConfigureRequest, r *provider.ConfigureResponse) {
	c, e := newClient(os.Getenv("VIRTUFOLD_ENDPOINT"), os.Getenv("VIRTUFOLD_TOKEN"))
	if e != nil {
		r.Diagnostics.AddError("VirtuFold connection unavailable", e.Error())
		return
	}
	r.ResourceData = c
	r.DataSourceData = c
}
func (*vfProvider) DataSources(context.Context) []func() datasource.DataSource {
	return []func() datasource.DataSource{func() datasource.DataSource { return &guestSource{} }, func() datasource.DataSource { return &hostSource{} }}
}
func (*vfProvider) Resources(context.Context) []func() resource.Resource {
	return []func() resource.Resource{func() resource.Resource { return &deviceResource{kind: "disk"} }, func() resource.Resource { return &deviceResource{kind: "nic"} }, func() resource.Resource { return &deviceResource{kind: "disk_attachment"} }, func() resource.Resource { return &deviceResource{kind: "nic_attachment"} }, func() resource.Resource { return &deviceResource{kind: "vm_power"} }, func() resource.Resource { return &deploymentCheck{} }, func() resource.Resource { return &readinessResource{} }, func() resource.Resource { return &vfResource{kind: "vm"} }, func() resource.Resource { return &vfResource{kind: "vnet"} }, func() resource.Resource { return &vfResource{kind: "subnet"} }}
}

type vfResource struct {
	kind string
	c    *client
}

func (r *vfResource) Metadata(_ context.Context, q resource.MetadataRequest, s *resource.MetadataResponse) {
	s.TypeName = q.ProviderTypeName + "_" + r.kind
}
func (r *vfResource) Configure(_ context.Context, q resource.ConfigureRequest, s *resource.ConfigureResponse) {
	if q.ProviderData != nil {
		var ok bool
		r.c, ok = q.ProviderData.(*client)
		if !ok {
			s.Diagnostics.AddError("Invalid provider configuration", "Expected a VirtuFold API client")
		}
	}
}
func stringField(description string) rs.StringAttribute {
	return rs.StringAttribute{Required: true, Description: description, PlanModifiers: []planmodifier.String{stringplanmodifier.RequiresReplace()}}
}
func (r *vfResource) Schema(_ context.Context, _ resource.SchemaRequest, s *resource.SchemaResponse) {
	name := stringField("Resource name. Changing this definition replaces the resource.")
	name.Validators = []validator.String{stringvalidator.RegexMatches(regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_-]{0,62}$`), "Start with a letter; use up to 63 letters, digits, underscores or hyphens.")}
	fields := map[string]rs.Attribute{"backend": rs.StringAttribute{Computed: true, Description: "Backend associated with this state; changing backends requires a separate workspace.", PlanModifiers: []planmodifier.String{stringplanmodifier.UseStateForUnknown()}}, "id": rs.StringAttribute{Computed: true, PlanModifiers: []planmodifier.String{stringplanmodifier.UseStateForUnknown()}}, "name": name}
	if r.kind == "vm" {
		for field, limits := range map[string][2]int64{"cpu": {1, 16}, "ram_mib": {512, 32768}, "disk_gib": {1, 512}} {
			fields[field] = rs.Int64Attribute{Required: true, Validators: []validator.Int64{int64validator.Between(limits[0], limits[1])}, PlanModifiers: []planmodifier.Int64{int64planmodifier.RequiresReplace()}}
		}
		cloudFields(fields)
		fields["network_id"] = stringField("Subnet network_id, or an explicit backend network identifier.")
		fields["accelerator"] = rs.StringAttribute{Optional: true, Computed: true, Default: stringdefault.StaticString("tcg"), Description: "Direct QEMU: tcg, kvm, hvf or whpx; ignored by libvirt.", Validators: []validator.String{stringvalidator.OneOf("tcg", "kvm", "hvf", "whpx")}, PlanModifiers: []planmodifier.String{stringplanmodifier.RequiresReplace()}}
		fields["power_state"] = rs.StringAttribute{Computed: true, Description: "Observed power state. Set running to control power. Cloud-image guests shut down gracefully during destroy; ISO guests require prior shutdown."}
	} else {
		fields["cidr"] = stringField("IPv4 network CIDR. Backend containment/overlap checks apply.")
		if r.kind == "subnet" {
			fields["vnet_id"] = stringField("Parent virtufold_vnet ID.")
			fields["mode"] = rs.StringAttribute{Required: true, Validators: []validator.String{stringvalidator.OneOf("nat", "isolated")}, PlanModifiers: []planmodifier.String{stringplanmodifier.RequiresReplace()}}
			fields["network_id"] = rs.StringAttribute{Computed: true, Description: "Backend network identifier to use in virtufold_vm."}
		}
	}
	s.Schema = rs.Schema{Description: "VirtuFold " + r.kind + ". Definition changes require replacement. Review plans; protect important VMs with lifecycle.prevent_destroy.", Attributes: fields}
}
func (r *vfResource) fields() []string {
	switch r.kind {
	case "vm":
		return []string{"name", "cpu", "ram_mib", "disk_gib", "iso", "network_id", "accelerator", "image_url", "image_sha256", "ipv4_address"}
	case "subnet":
		return []string{"name", "cidr", "vnet_id", "mode"}
	default:
		return []string{"name", "cidr"}
	}
}

type getter interface {
	GetAttribute(context.Context, path.Path, interface{}) diag.Diagnostics
}

func (r *vfResource) values(ctx context.Context, g getter, d *diag.Diagnostics) map[string]any {
	result := map[string]any{}
	for _, field := range r.fields() {
		if field == "cpu" || field == "ram_mib" || field == "disk_gib" {
			var v types.Int64
			d.Append(g.GetAttribute(ctx, path.Root(field), &v)...)
			result[field] = v.ValueInt64()
		} else {
			var v types.String
			d.Append(g.GetAttribute(ctx, path.Root(field), &v)...)
			result[field] = v.ValueString()
		}
	}
	return result
}
func (r *vfResource) Create(ctx context.Context, q resource.CreateRequest, s *resource.CreateResponse) {
	values := r.values(ctx, q.Plan, &s.Diagnostics)
	if s.Diagnostics.HasError() {
		return
	}
	var host struct {
		Direct bool `json:"direct"`
	}
	if e := r.c.call(ctx, "GET", "/api/host/inventory", nil, &host); e != nil {
		s.Diagnostics.AddError("Cannot inspect host", e.Error())
		return
	}
	backend := "libvirt"
	if host.Direct {
		backend = "direct-qemu"
	}
	data := map[string]any{"name": values["name"]}
	route := "/api/host/" + r.kind
	if r.kind == "vm" {
		data = map[string]any{"name": values["name"], "iso": values["iso"], "cpu": values["cpu"], "ram": values["ram_mib"], "size": values["disk_gib"], "guestProfile": "linux-bios"}
		if host.Direct {
			data["network"] = values["network_id"]
			data["accelerator"] = values["accelerator"]
		} else {
			data["networkId"] = values["network_id"]
		}
		route = "/api/persistent-vms"
		if values["image_url"] != "" {
			if !host.Direct {
				s.Diagnostics.AddError("Backend unavailable", "Automated OS setup currently requires the direct-QEMU backend.")
				return
			}
			data["imageUrl"] = values["image_url"]
			data["imageSha256"] = values["image_sha256"]
			data["ipv4Address"] = values["ipv4_address"]
			data["cloudInit"] = cloudValues(ctx, q.Plan, &s.Diagnostics)
			if s.Diagnostics.HasError() {
				return
			}
			route = "/api/persistent-vms/cloud"
		}
	} else {
		data["cidr"] = values["cidr"]
		if r.kind == "subnet" {
			data["vnetId"] = values["vnet_id"]
			data["mode"] = values["mode"]
			if !host.Direct && values["mode"] == "isolated" {
				data["mode"] = "internal"
			}
		}
	}
	var created struct {
		ID        string `json:"id"`
		NetworkID string `json:"networkId"`
	}
	if e := r.c.call(ctx, "POST", route, data, &created); e != nil {
		s.Diagnostics.AddError("Create failed", e.Error()+". Creation could not be confirmed. Inspect the portal for a resource retained after interruption before retrying; resources are never adopted by name.")
		return
	}
	if !uuid.MatchString(created.ID) {
		s.Diagnostics.AddError("Invalid resource identity", "The service did not return a resource UUID. Inspect the portal before retrying.")
		return
	}
	s.State.Raw = q.Plan.Raw
	s.State.Schema = q.Plan.Schema
	s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("backend"), backend)...)
	s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("id"), created.ID)...)
	if r.kind == "vm" {
		power := "shut off"
		var running types.Bool
		s.Diagnostics.Append(q.Plan.GetAttribute(ctx, path.Root("running"), &running)...)
		if running.ValueBool() {
			if err := r.c.power(ctx, created.ID, true); err != nil {
				s.Diagnostics.AddError("VM created; start failed", err.Error())
			} else {
				power = "running"
			}
		}
		s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("power_state"), power)...)
		s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("running"), power == "running")...)
	}
	if r.kind == "subnet" {
		network := created.NetworkID
		if network == "" {
			network = "shared:" + created.ID
		}
		s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("network_id"), network)...)
	}
}
func (r *vfResource) Read(ctx context.Context, q resource.ReadRequest, s *resource.ReadResponse) {
	var id types.String
	s.Diagnostics.Append(q.State.GetAttribute(ctx, path.Root("id"), &id)...)
	if s.Diagnostics.HasError() {
		return
	}
	if !uuid.MatchString(id.ValueString()) {
		s.Diagnostics.AddError("Invalid resource identity", "Expected a resource UUID")
		return
	}
	var inventory map[string]json.RawMessage
	if e := r.c.call(ctx, "GET", "/api/host/inventory", nil, &inventory); e != nil {
		s.Diagnostics.AddError("Read failed", e.Error())
		return
	}
	var direct bool
	if e := json.Unmarshal(inventory["direct"], &direct); e != nil && inventory["direct"] != nil {
		s.Diagnostics.AddError("Backend unavailable", e.Error())
		return
	}
	actual := "libvirt"
	if direct {
		actual = "direct-qemu"
	}
	var expected types.String
	s.Diagnostics.Append(q.State.GetAttribute(ctx, path.Root("backend"), &expected)...)
	if expected.ValueString() != actual {
		s.Diagnostics.AddError("Backend changed; state retained", "Reopen the original backend for this workspace. Use a different workspace and state for another backend.")
		return
	}
	key := map[string]string{"vm": "machines", "vnet": "vnets", "subnet": "subnets"}[r.kind]
	var rows []map[string]any
	raw, ok := inventory[key]
	if !ok {
		s.Diagnostics.AddError("Read failed", "Host inventory is missing "+key+"; state was retained")
		return
	}
	if e := json.Unmarshal(raw, &rows); e != nil {
		s.Diagnostics.AddError("Read failed", e.Error())
		return
	}
	for _, row := range rows {
		if row["id"] != id.ValueString() {
			continue
		}
		if row["managed"] == false || row["error"] != nil || row["state"] == "unknown" {
			s.Diagnostics.AddError("Ownership or state unresolved", "Check the resource in the portal; provider state was retained")
			return
		}
		for field, value := range row {
			target := map[string]string{"name": "name", "cidr": "cidr", "vnetId": "vnet_id", "cpu": "cpu", "ram": "ram_mib", "size": "disk_gib", "accelerator": "accelerator", "state": "power_state"}[field]
			if target == "" {
				continue
			}
			if target == "power_state" && r.kind != "vm" {
				continue
			}
			if target == "cidr" && r.kind == "vm" {
				continue
			}
			if n, ok := value.(float64); ok {
				s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root(target), int64(n))...)
			} else {
				s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root(target), value)...)
			}
		}
		if r.kind == "vm" {
			s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("running"), row["state"] == "running")...)
			var direct bool
			_ = json.Unmarshal(inventory["direct"], &direct)
			var networks []map[string]any
			_ = json.Unmarshal(inventory["networks"], &networks)
			network, _ := row["network"].(string)
			if direct {
				hardware, _ := row["hardware"].(map[string]any)
				allNics, _ := hardware["nics"].([]any)
				var nics []any
				for _, value := range allNics {
					nic, _ := value.(map[string]any)
					resourceID, _ := nic["resourceId"].(string)
					if uuid.MatchString(resourceID) {
						continue
					}
					nics = append(nics, value)
				}
				expectedNics := 1
				if row["provisioning"] != nil {
					expectedNics = 2
				}
				if len(nics) != expectedNics {
					s.Diagnostics.AddError("VM networking changed", "This provider manages one embedded NIC. Review the VM in the portal; state was retained.")
					return
				}
				nic, _ := nics[0].(map[string]any)
				network, _ = nic["network"].(string)
			} else {
				observed, _ := row["networks"].([]any)
				if len(observed) != 1 {
					s.Diagnostics.AddError("VM networking changed", "This provider requires one libvirt network interface; state was retained.")
					return
				}
				observedName, _ := observed[0].(string)
				network = ""
				for _, candidate := range networks {
					if candidate["name"] == observedName {
						network, _ = candidate["id"].(string)
						break
					}
				}
			}
			if network == "" {
				s.Diagnostics.AddError("VM network unresolved", "No backend network identifier; state was retained.")
				return
			}
			s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("network_id"), network)...)
		}
		if r.kind == "subnet" {
			network, _ := row["networkId"].(string)
			if network == "" {
				s.Diagnostics.AddError("Read failed", "Subnet has no network identifier")
				return
			}
			s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("network_id"), network)...)
			mode := row["mode"]
			if mode == "internal" {
				mode = "isolated"
			}
			s.Diagnostics.Append(s.State.SetAttribute(ctx, path.Root("mode"), mode)...)
		}
		return
	}
	s.State.RemoveResource(ctx)
}
func (r *vfResource) Delete(ctx context.Context, q resource.DeleteRequest, s *resource.DeleteResponse) {
	var id types.String
	s.Diagnostics.Append(q.State.GetAttribute(ctx, path.Root("id"), &id)...)
	if s.Diagnostics.HasError() {
		return
	}
	if !uuid.MatchString(id.ValueString()) {
		s.Diagnostics.AddError("Invalid identity", "Expected UUID")
		return
	}
	read := resource.ReadResponse{State: q.State}
	r.Read(ctx, resource.ReadRequest{State: q.State}, &read)
	s.Diagnostics.Append(read.Diagnostics...)
	if s.Diagnostics.HasError() || read.State.Raw.IsNull() {
		return
	}
	route := "/api/host/remove-" + r.kind
	var data any = map[string]string{"id": id.ValueString()}
	if r.kind == "vm" {
		var image types.String
		s.Diagnostics.Append(q.State.GetAttribute(ctx, path.Root("image_url"), &image)...)
		if !image.IsNull() && image.ValueString() != "" {
			var rows []struct{ ID, State string }
			if err := r.c.call(ctx, "GET", "/api/persistent-vms", nil, &rows); err != nil {
				s.Diagnostics.AddError("Cannot inspect VM", err.Error())
				return
			}
			for _, row := range rows {
				if row.ID == id.ValueString() && row.State != "shut off" {
					if err := r.c.power(ctx, id.ValueString(), false); err != nil {
						s.Diagnostics.AddError("Shutdown failed; VM retained", err.Error())
						return
					}
				}
			}
		}
		route = "/api/persistent-vms/" + id.ValueString() + "/remove"
		data = map[string]any{}
	}
	if e := r.c.call(ctx, "POST", route, data, nil); e != nil {
		s.Diagnostics.AddError("Delete failed; state retained", e.Error()+". Shut down VMs and remove dependent resources first.")
	}
}
func main() {
	if e := providerserver.Serve(context.Background(), func() provider.Provider { return &vfProvider{} }, providerserver.ServeOpts{Address: address}); e != nil {
		fmt.Fprintln(os.Stderr, e)
		os.Exit(1)
	}
}
