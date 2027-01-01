package main

// Backups (web/backup.js): one .zip a day in an ordinary folder, which can be on another drive. Each is made once.
// Nothing here changes or deletes one, and syncing never sees them.

import (
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

func (a *App) backupPlace() string { return filepath.Join(a.shelf.dir, "backup-folder.txt") }

func (a *App) backupFolder() string {
	if b, err := os.ReadFile(a.backupPlace()); err == nil && filepath.IsAbs(strings.TrimSpace(string(b))) {
		return strings.TrimSpace(string(b))
	}
	at := filepath.Dir(a.out.docs)
	if old := filepath.Join(at, "Neptunia backups"); isDir(old) { // from 1.8.0 to 1.8.2, whose backups stay together with the new ones
		return old
	}
	return filepath.Join(at, "Neptuna backups")
}

func (a *App) backup(w http.ResponseWriter, r *http.Request) {
	dir := a.backupFolder()
	switch r.Method {
	case "GET":
		type one struct {
			Name string `json:"name"`
			Size int64  `json:"size"`
		}
		list := []one{}
		es, _ := os.ReadDir(dir)
		for _, e := range es {
			if i, err := e.Info(); err == nil && i.Mode().IsRegular() && (strings.HasPrefix(e.Name(), "Neptuna backup ") || strings.HasPrefix(e.Name(), "Neptunia backup ")) && strings.HasSuffix(e.Name(), ".zip") {
				list = append(list, one{e.Name(), i.Size()})
			}
		}
		reply(w, map[string]any{"folder": dir, "list": list})
	case "PUT":
		if r.ContentLength <= 0 {
			http.Error(w, "no length", 411)
			return
		}
		if i, err := os.Stat(filepath.VolumeName(dir) + string(filepath.Separator)); err != nil || !i.IsDir() {
			http.Error(w, "the drive it goes on isn't there", 500)
			return
		}
		name := free(dir, fileName(r.URL.Query().Get("name"), "Neptuna backup"), ".zip", func(string) bool { return false })
		if err := writeOnce(filepath.Join(dir, name), r.Body, r.ContentLength); err != nil {
			fail(w, err)
			return
		}
		w.Write([]byte(filepath.Join(dir, name)))
	case "POST":
		if r.URL.Query().Get("do") == "show" {
			es, _ := os.ReadDir(dir)
			for i := len(es) - 1; i >= 0; i-- {
				if strings.HasSuffix(es[i].Name(), ".zip") {
					showInFolder(filepath.Join(dir, es[i].Name()))
					return
				}
			}
			http.Error(w, "There's no backup in that folder yet.", 404)
			return
		}
		to := filepath.Clean(strings.Trim(r.URL.Query().Get("folder"), `" `))
		if err := a.moveBackups(to); err != nil {
			http.Error(w, err.Error(), 400)
		}
	}
}

func (a *App) moveBackups(to string) error {
	if !filepath.IsAbs(to) {
		return errors.New("Type the whole path, like D:\\Backups.")
	}
	own, _ := filepath.Abs(a.shelf.dir)
	if rel, err := filepath.Rel(own, to); err == nil && !strings.HasPrefix(rel, "..") {
		return errors.New("That's the folder the novels themselves are in. Choose another.")
	}
	if err := os.MkdirAll(to, 0o755); err != nil {
		return errors.New("That folder can't be made.")
	}
	f, err := os.CreateTemp(to, "neptuna-*.tmp")
	if err != nil {
		return errors.New("Nothing can be written in that folder.")
	}
	f.Close()
	os.Remove(f.Name())
	return write(a.backupPlace(), strings.NewReader(to), int64(len(to)))
}

func isDir(p string) bool { i, err := os.Stat(p); return err == nil && i.IsDir() }
