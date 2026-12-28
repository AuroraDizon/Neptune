package main

// The PDF of a novel: the page makes one long sheet (web/export.js), and Edge, which shows Neptune's window
// anyway, prints it to a file without showing anything. The sheet carries its fonts and can't fetch or run a thing.

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

func makePDF(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, "no", 405)
		return
	}
	b, err := io.ReadAll(io.LimitReader(r.Body, 200<<20))
	if err != nil {
		return
	}
	pdf, err := printed(r.Context(), b)
	if err != nil {
		fail(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Write(pdf)
}

func printed(ctx context.Context, page []byte) ([]byte, error) {
	exe := browser()
	if exe == "" {
		return nil, errors.New("Edge or Chrome wasn't found.")
	}
	dir, err := os.MkdirTemp("", "neptune-pdf-")
	if err != nil {
		return nil, err
	}
	defer func() { // the browser lets go of its files a moment after it's done
		for range 20 {
			if os.RemoveAll(dir) == nil {
				return
			}
			time.Sleep(200 * time.Millisecond)
		}
	}()
	in, out := filepath.Join(dir, "page.html"), filepath.Join(dir, "novel.pdf")
	if err := os.WriteFile(in, page, 0o600); err != nil {
		return nil, err
	}
	ctx, stop := context.WithTimeout(ctx, 3*time.Minute)
	defer stop()
	p := filepath.ToSlash(in)
	if !strings.HasPrefix(p, "/") {
		p = "/" + p
	}
	c := exec.CommandContext(ctx, exe, "--headless", "--disable-gpu", "--no-first-run", "--disable-extensions", "--disable-sync", "--user-data-dir="+filepath.Join(dir, "profile"),
		"--no-pdf-header-footer", "--print-to-pdf="+out, (&url.URL{Scheme: "file", Path: p}).String())
	quiet(c)
	if err := c.Run(); err != nil {
		return nil, err
	}
	pdf, err := os.ReadFile(out)
	if err == nil && !strings.HasPrefix(string(pdf[:min(len(pdf), 5)]), "%PDF-") {
		err = errors.New("The PDF didn't come out whole.")
	}
	return pdf, err
}
