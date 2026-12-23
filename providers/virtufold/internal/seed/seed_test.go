package seed

import (
	"github.com/diskfs/go-diskfs/backend/file"
	"github.com/diskfs/go-diskfs/filesystem/iso9660"
	"io"
	"os"
	"path/filepath"
	"testing"
)

func TestCreate(t *testing.T) {
	target := filepath.Join(t.TempDir(), "seed.iso")
	files := map[string]string{"user-data": "#cloud-config\nhostname: test\n", "meta-data": "instance-id: test\n", "network-config": "version: 2\n"}
	if err := Create(target, files); err != nil {
		t.Fatal(err)
	}
	handle, err := os.Open(target)
	if err != nil {
		t.Fatal(err)
	}
	defer handle.Close()
	fs, err := iso9660.Read(file.New(handle, true), 16*1024*1024, 0, 2048)
	if err != nil {
		t.Fatal(err)
	}
	defer fs.Close()
	for name, want := range files {
		f, err := fs.OpenFile(name, os.O_RDONLY)
		if err != nil {
			t.Fatal(err)
		}
		b, err := io.ReadAll(f)
		f.Close()
		if err != nil || string(b) != want {
			t.Fatalf("%s round trip failed: %v", name, err)
		}
	}
	if err := Create(target, files); err == nil {
		t.Fatal("overwrote existing seed")
	}
	if err := Create(filepath.Join(t.TempDir(), "bad.iso"), map[string]string{"../bad": "no"}); err == nil {
		t.Fatal("accepted invalid seed files")
	}
}
