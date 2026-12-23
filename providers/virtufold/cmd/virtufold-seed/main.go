package main

import (
	"encoding/json"
	"fmt"
	"github.com/CodeDriveRepeat/VirtuFold/providers/virtufold/internal/seed"
	"io"
	"os"
)

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "Usage: virtufold-seed NEW_ISO_PATH (NoCloud files as JSON on stdin)")
		os.Exit(2)
	}
	data, e := io.ReadAll(io.LimitReader(os.Stdin, 131073))
	if e != nil || len(data) > 131072 {
		fmt.Fprintln(os.Stderr, "Seed input exceeds its limit")
		os.Exit(1)
	}
	var files map[string]string
	if e = json.Unmarshal(data, &files); e == nil {
		e = seed.Create(os.Args[1], files)
	}
	if e != nil {
		fmt.Fprintln(os.Stderr, "Cannot build NoCloud media:", e)
		os.Exit(1)
	}
}
