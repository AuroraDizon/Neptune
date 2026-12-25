package main

// The ordinary files in Documents\Neptune: a Word copy of the whole novel, and every scene as a text
// file in its chapter's folder. A scene changed there in another program comes back into Neptune.
// Nothing that Neptune didn't write itself is ever replaced or removed.

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode/utf16"
	"unicode/utf8"
)

type Out struct {
	dir, docs string
	mu        sync.Mutex
}

type left struct { // a file as Neptune left it: if it's different now, someone else changed it
	Path string // inside the novel's folder
	Time time.Time
	Size int64
	Text string `json:",omitempty"`
}

type outList struct {
	Folder string
	Word   left
	Scenes map[string]left
}

type outScene struct {
	ID, Chapter, Name, Text, Seen string // Seen: the outside change that is now part of Text
}

type outJob struct {
	Title  string
	Word   []byte
	Scenes []outScene
}

type outside struct {
	ID   string `json:"id"`
	Base string `json:"base"`
	Text string `json:"text"`
	Seen string `json:"seen"`
}

func (o *Out) listFile(id string) string { return filepath.Join(o.dir, "copies", id+".json") }

func (o *Out) load(id string) outList {
	l := outList{Scenes: map[string]left{}}
	if b, err := os.ReadFile(o.listFile(id)); err == nil {
		json.Unmarshal(b, &l)
		if l.Scenes == nil {
			l.Scenes = map[string]left{}
		}
	}
	return l
}

func (o *Out) save(id string, l outList) error {
	b, _ := json.Marshal(l)
	return write(o.listFile(id), bytes.NewReader(b), int64(len(b)))
}

func (f left) same(root string) bool {
	i, err := os.Stat(filepath.Join(root, f.Path))
	return f.Path != "" && err == nil && i.Size() == f.Size && i.ModTime().Equal(f.Time)
}

func stamp(root, rel, text string) (left, error) {
	i, err := os.Stat(filepath.Join(root, rel))
	if err != nil {
		return left{}, err
	}
	return left{rel, i.ModTime(), i.Size(), text}, nil
}

func sum(s string) string { h := sha256.Sum256([]byte(s)); return hex.EncodeToString(h[:8]) }

func plainOf(b []byte) (string, bool) { // Notepad may save as UTF-16
	if len(b) >= 2 && len(b)%2 == 0 && (b[0] == 0xff && b[1] == 0xfe || b[0] == 0xfe && b[1] == 0xff) {
		u := make([]uint16, 0, len(b)/2)
		for i := 2; i+1 < len(b); i += 2 {
			if b[0] == 0xff {
				u = append(u, uint16(b[i])|uint16(b[i+1])<<8)
			} else {
				u = append(u, uint16(b[i+1])|uint16(b[i])<<8)
			}
		}
		b = []byte(string(utf16.Decode(u)))
	}
	b = bytes.TrimPrefix(b, []byte("\xef\xbb\xbf"))
	return strings.ReplaceAll(string(b), "\r", ""), utf8.Valid(b)
}

// changed lists the scenes whose text file was changed by another program.
func (o *Out) changed(id string) []outside {
	o.mu.Lock()
	defer o.mu.Unlock()
	l, out, dirty := o.load(id), []outside{}, false
	for scene, f := range l.Scenes {
		if f.same(l.Folder) {
			continue
		}
		b, err := os.ReadFile(filepath.Join(l.Folder, f.Path))
		if err != nil {
			continue // removed or busy: the scene in Neptune stays as it is
		}
		t, ok := plainOf(b)
		if !ok || strings.TrimSpace(t) == "" && f.Text != "" { // an emptied file is more likely an accident
			continue
		}
		if t == f.Text { // only its date changed
			if n, err := stamp(l.Folder, f.Path, f.Text); err == nil {
				l.Scenes[scene], dirty = n, true
			}
			continue
		}
		out = append(out, outside{scene, f.Text, t, sum(t)})
	}
	if dirty {
		o.save(id, l)
	}
	return out
}

func exists(p string) bool { _, err := os.Lstat(p); return err == nil }

func free(dir, base, ext string, mine func(string) bool) string {
	for n := 1; ; n++ {
		p := base + ext
		if n > 1 {
			p = fmt.Sprintf("%s (%d)%s", base, n, ext)
		}
		if mine(p) || !exists(filepath.Join(dir, p)) || n > 999 {
			return p
		}
	}
}

// put brings the ordinary files up to date. busy names one that another program is holding.
func (o *Out) put(id string, j outJob) (folder, busy string, err error) {
	o.mu.Lock()
	defer o.mu.Unlock()
	l := o.load(id)
	want := fileName(j.Title, "Novel")
	have := l.Folder != "" && exists(l.Folder)
	name := free(o.docs, want, "", func(p string) bool { return have && strings.EqualFold(filepath.Join(o.docs, p), l.Folder) })
	if to := filepath.Join(o.docs, name); !have {
		l = outList{Folder: to, Scenes: map[string]left{}}
	} else if to != l.Folder {
		if os.Rename(l.Folder, to) == nil {
			l.Folder = to
		} else {
			busy = filepath.Base(l.Folder)
		}
	}
	root := l.Folder
	if err = os.MkdirAll(root, 0o755); err != nil {
		return
	}
	oldDirs, taken, next := map[string]bool{}, map[string]bool{}, map[string]left{}
	nChap, nScene, lastChap := 0, 0, "\x00"
	type plan struct {
		s   outScene
		rel string
	}
	var plans []plan
	for _, s := range j.Scenes {
		if s.Chapter != lastChap {
			nChap, nScene, lastChap = nChap+1, 0, s.Chapter
		}
		nScene++
		chap := s.Chapter
		if i := strings.IndexByte(chap, 0); i >= 0 { // the page adds the chapter's id: two may share a name
			chap = chap[:i]
		}
		plans = append(plans, plan{s, filepath.Join("Scenes", fmt.Sprintf("%02d %s", nChap, fileName(chap, "Chapter")), fmt.Sprintf("%02d %s", nScene, fileName(s.Name, "Scene")))})
	}
	wanted := map[string]bool{}
	for _, p := range plans {
		wanted[strings.ToLower(p.rel+".txt")] = true
	}
	// files that move out of the way first, so that two scenes can trade places
	for scene, f := range l.Scenes {
		keep := false
		for _, p := range plans {
			keep = keep || p.s.ID == scene && strings.EqualFold(p.rel+".txt", f.Path)
		}
		if keep || !f.same(root) {
			continue
		}
		if os.Remove(filepath.Join(root, f.Path)) == nil {
			oldDirs[filepath.Dir(f.Path)] = true
			f.Path = ""
			l.Scenes[scene] = f
		} else {
			busy = filepath.Base(f.Path)
		}
	}
	for _, p := range plans {
		old, had := l.Scenes[p.s.ID]
		mine := had && old.Path != "" && old.same(root)
		if had && old.Path != "" && !mine && exists(filepath.Join(root, old.Path)) {
			b, e := os.ReadFile(filepath.Join(root, old.Path))
			t, ok := plainOf(b)
			if e != nil || !ok || strings.TrimSpace(t) == "" && old.Text != "" {
				if e != nil {
					busy = filepath.Base(old.Path)
				}
				next[p.s.ID] = old
				continue
			}
			if p.s.Seen != sum(t) && t != old.Text { // changed again: it comes in with the next look
				next[p.s.ID] = old
				taken[strings.ToLower(old.Path)] = true
				continue
			}
			mine = true
		}
		rel := free(root, p.rel, ".txt", func(q string) bool {
			return !taken[strings.ToLower(q)] && mine && strings.EqualFold(q, old.Path)
		})
		taken[strings.ToLower(rel)] = true
		if mine && rel == old.Path && old.Text == p.s.Text && old.same(root) {
			next[p.s.ID] = old
			continue
		}
		os.MkdirAll(filepath.Dir(filepath.Join(root, rel)), 0o755)
		if e := write(filepath.Join(root, rel), strings.NewReader(strings.ReplaceAll(p.s.Text, "\n", "\r\n")), -1); e != nil {
			busy = filepath.Base(rel)
			if had {
				next[p.s.ID] = old
			}
			continue
		}
		if mine && old.Path != "" && !strings.EqualFold(old.Path, rel) {
			os.Remove(filepath.Join(root, old.Path))
			oldDirs[filepath.Dir(old.Path)] = true
		}
		if f, e := stamp(root, rel, p.s.Text); e == nil {
			next[p.s.ID] = f
		}
	}
	l.Scenes = next
	for d := range oldDirs {
		os.Remove(filepath.Join(root, d)) // refuses if there's anything in it
	}
	if len(j.Word) > 0 {
		mine := l.Word.same(root)
		rel := free(root, want, ".docx", func(q string) bool { return mine && strings.EqualFold(q, l.Word.Path) })
		if e := write(filepath.Join(root, rel), bytes.NewReader(j.Word), int64(len(j.Word))); e != nil {
			busy = rel
		} else {
			if mine && !strings.EqualFold(rel, l.Word.Path) {
				os.Remove(filepath.Join(root, l.Word.Path))
			}
			if f, e := stamp(root, rel, ""); e == nil {
				l.Word = f
			}
		}
	}
	return root, busy, o.save(id, l)
}
