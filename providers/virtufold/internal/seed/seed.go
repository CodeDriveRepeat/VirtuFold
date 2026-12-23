package seed

import (
	"fmt"
	"github.com/diskfs/go-diskfs/backend/file"
	"github.com/diskfs/go-diskfs/filesystem/iso9660"
	"os"
)

// Create writes only the three NoCloud files to a new private image.
func Create(output string, files map[string]string) (err error) {
	if len(files) != 3 {
		return fmt.Errorf("expected user-data, meta-data and network-config")
	}
	for key, value := range files {
		if (key != "user-data" && key != "meta-data" && key != "network-config") || len(value) == 0 || len(value) > 65536 {
			return fmt.Errorf("invalid NoCloud file")
		}
	}
	target, err := os.OpenFile(output, os.O_CREATE|os.O_EXCL|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer func() {
		_ = target.Close()
		if err != nil {
			_ = os.Remove(output)
		}
	}()
	const size = 16 * 1024 * 1024
	if err = target.Truncate(size); err != nil {
		return err
	}
	workspace, err := os.MkdirTemp("", "virtufold-seed-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(workspace)
	fs, err := iso9660.Create(file.New(target, false), size, 0, 2048, workspace)
	if err != nil {
		return err
	}
	defer fs.Close()
	for _, name := range []string{"user-data", "meta-data", "network-config"} {
		handle, e := fs.OpenFile(name, os.O_CREATE|os.O_RDWR)
		if e != nil {
			return e
		}
		_, e = handle.Write([]byte(files[name]))
		closeErr := handle.Close()
		if e != nil {
			return e
		}
		if closeErr != nil {
			return closeErr
		}
	}
	if err = fs.Finalize(iso9660.FinalizeOptions{VolumeIdentifier: "CIDATA", RockRidge: true}); err != nil {
		return err
	}
	return target.Sync()
}
