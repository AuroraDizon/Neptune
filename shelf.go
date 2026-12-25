package main

// Novels on disk. Each is a folder in Neptune's own data folder:
//   novel.json              order of chapters and scenes, people, places, ideas, currents
//   scenes/<scene>.json     one scene's name, card, notes and text
//   history/<scene>.json    its older versions
//   days/<device>.json      words written each day, for each device
//   scrap.json              scrap paper
//   base/<thing>.json       what this device last had in common with the home server
// Beside them: settings.json, reading.pdf (the PDF that's open), and notebooks/, the parts of
// Tempest's notebooks that were looked at here, for when the home server can't be reached.
// And warp/<novel>/, snapshots of whole novels: each file is made once and never written over.
// Other files are always replaced whole. The ordinary copies people can open are in out.go.

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

type Shelf struct{ dir string }

var (
	goodID   = regexp.MustCompile(`^[A-Za-z0-9-]{1,40}$`)
	goodPath = regexp.MustCompile(`^(settings\.json|notebooks\.json|reading\.pdf|warp/[A-Za-z0-9-]{1,40}/\d{13}-[ambj]-\d{1,9}\.neptune|notebooks/[A-Za-z0-9-][A-Za-z0-9.-]{0,150}|[A-Za-z0-9-]{1,40}/((novel|scrap)\.json|(scenes|history|days|base)/[A-Za-z0-9-]{1,40}\.json))$`)
)

func (s *Shelf) novels() string { return filepath.Join(s.dir, "novels") }

func (s *Shelf) path(name string) string {
	if !goodPath.MatchString(name) {
		return ""
	}
	if !strings.Contains(name, "/") || strings.HasPrefix(name, "notebooks/") || isWarp(name) {
		return filepath.Join(s.dir, filepath.FromSlash(name))
	}
	return filepath.Join(s.novels(), filepath.FromSlash(name))
}

func (s *Shelf) list() []string {
	out := []string{}
	es, _ := os.ReadDir(s.novels())
	for _, e := range es {
		if _, err := os.Stat(filepath.Join(s.novels(), e.Name(), "novel.json")); err == nil && goodID.MatchString(e.Name()) {
			out = append(out, e.Name())
		}
	}
	return out
}

// folder sends every file of one kind as one answer: {"scene id": {...}, ...}. One that can't be
// read is null, so that it doesn't take the others with it.
func (s *Shelf) folder(id, kind string, w io.Writer) error {
	dir := filepath.Join(s.novels(), id, kind)
	es, err := os.ReadDir(dir)
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	sep := "{"
	for _, e := range es {
		p, ok := strings.CutSuffix(e.Name(), ".json")
		if !ok || !goodID.MatchString(p) {
			continue
		}
		b, err := os.ReadFile(filepath.Join(dir, e.Name()))
		if err != nil || !json.Valid(b) {
			b = []byte("null")
		}
		fmt.Fprintf(w, "%s%q:", sep, p)
		w.Write(b)
		sep = ","
	}
	if sep == "{" {
		io.WriteString(w, "{")
	}
	_, err = io.WriteString(w, "}")
	return err
}

func (s *Shelf) drop(id string) error { return os.RemoveAll(filepath.Join(s.novels(), id)) }

// write puts a whole file in place at once, so a power cut leaves either the old one or the new one.
func write(name string, r io.Reader, size int64) error {
	if err := os.MkdirAll(filepath.Dir(name), 0o700); err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(name), "new-*.tmp")
	if err != nil {
		return err
	}
	n, err := io.Copy(f, r)
	if err == nil && size >= 0 && n != size {
		err = errors.New("the file didn't arrive whole")
	}
	if err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	for i := 0; err == nil; i++ { // a virus scanner may hold the old one for a moment
		if err = os.Rename(f.Name(), name); err == nil {
			return nil
		} else if i < 8 {
			time.Sleep(60 * time.Millisecond)
			err = nil
		}
	}
	os.Remove(f.Name())
	return err
}

var badName = regexp.MustCompile(`[<>:"/\\|?*\x00-\x1f]+`)
var reserved = regexp.MustCompile(`(?i)^(con|prn|aux|nul|com\d|lpt\d)(\.|$)`)

func fileName(s, instead string) string {
	s = strings.Trim(strings.Join(strings.Fields(badName.ReplaceAllString(s, " ")), " "), " .")
	if r := []rune(s); len(r) > 70 {
		s = strings.Trim(string(r[:70]), " .")
	}
	if s == "" {
		return instead
	}
	if reserved.MatchString(s) {
		s = "_" + s
	}
	return s
}

func isWarp(name string) bool { return strings.HasPrefix(name, "warp/") }

// warps lists every novel's snapshots, also of novels that are gone.
func (s *Shelf) warps() (map[string][]string, error) {
	out := map[string][]string{}
	ds, err := os.ReadDir(filepath.Join(s.dir, "warp"))
	if err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	for _, d := range ds {
		if !goodID.MatchString(d.Name()) {
			continue
		}
		fs, err := os.ReadDir(filepath.Join(s.dir, "warp", d.Name()))
		if err != nil {
			return nil, err
		}
		for _, f := range fs {
			if goodPath.MatchString("warp/" + d.Name() + "/" + f.Name()) {
				out[d.Name()] = append(out[d.Name()], f.Name())
			}
		}
	}
	return out, nil
}

// writeOnce makes a new file, and never touches one that is there.
func writeOnce(name string, r io.Reader, size int64) error {
	if err := os.MkdirAll(filepath.Dir(name), 0o700); err != nil {
		return err
	}
	f, err := os.OpenFile(name, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	n, err := io.Copy(f, r)
	if err == nil && size >= 0 && n != size {
		err = errors.New("the file didn't arrive whole")
	}
	if err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		os.Remove(name) // made just now, and not whole
		return err
	}
	os.Chmod(name, 0o400) // read-only, for other programs too
	return nil
}

// warpCopy puts a snapshot in Documents under a name of its own.
func warpCopy(from, dir, title string) error {
	b, err := os.ReadFile(from)
	if err != nil {
		return err
	}
	stamp := "" // the time at the end of the title mustn't be cut off
	if i := len(title) - len(" 2006-01-02 15.04"); i > 0 {
		title, stamp = title[:i], title[i:]
	}
	base := fileName(title, "Novel") + stamp
	for i := 1; i < 100; i++ {
		n := base
		if i > 1 {
			n = fmt.Sprintf("%s (%d)", base, i)
		}
		if err = writeOnce(filepath.Join(dir, n+".neptune"), bytes.NewReader(b), int64(len(b))); !errors.Is(err, os.ErrExist) {
			return err
		}
	}
	return err
}
