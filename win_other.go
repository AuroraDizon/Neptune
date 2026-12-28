//go:build !windows

package main

// Only so Neptune can be built and tested away from Windows.

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
)

func documents() string                    { h, _ := os.UserHomeDir(); return filepath.Join(h, "Documents") }
func openWindow(url, profile string) error { fmt.Println(url); return nil }
func nameWindows()                         {}
func bringForward()                        {}
func showInFolder(p string)                { fmt.Println("show", p) }
func showError(s string)                   { fmt.Fprintln(os.Stderr, s) }
func browser() string {
	for _, n := range []string{"chromium", "chromium-browser", "google-chrome"} {
		if p, err := exec.LookPath(n); err == nil {
			return p
		}
	}
	return ""
}
func quiet(*exec.Cmd) {}
