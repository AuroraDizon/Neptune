package main

// The page may not ask an address on the home network by itself, so its requests to the home
// server (Solless Sync) go through here. What they carry is already locked.

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

var toServer = &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func passOn(w http.ResponseWriter, r *http.Request) {
	var q struct {
		Method, URL string
		Headers     map[string]string
		Timeout     int
	}
	to, err := url.QueryUnescape(strings.ReplaceAll(r.Header.Get("X-To"), "+", "%2B"))
	if err == nil {
		err = json.Unmarshal([]byte(to), &q)
	}
	u, e := url.Parse(q.URL) // only a sync server's own addresses, whatever the page asks for
	if err != nil || e != nil || r.Method != "POST" || !(u.Path == "/hello" || strings.HasPrefix(u.Path, "/v1/")) {
		http.Error(w, "bad request", 400)
		return
	}
	body, err := io.ReadAll(r.Body)
	if err != nil {
		return
	}
	ctx, stop := context.WithTimeout(r.Context(), time.Duration(min(max(q.Timeout, 1000), 600000))*time.Millisecond)
	defer stop()
	req, err := http.NewRequestWithContext(ctx, q.Method, q.URL, bytes.NewReader(body))
	if err != nil {
		http.Error(w, err.Error(), 502)
		return
	}
	for k, v := range q.Headers {
		req.Header.Set(k, v)
	}
	a, err := toServer.Do(req)
	if err != nil {
		http.Error(w, err.Error(), 502)
		return
	}
	defer a.Body.Close()
	got, err := io.ReadAll(a.Body) // whole or not at all
	if err != nil {
		http.Error(w, err.Error(), 502)
		return
	}
	h := map[string]string{}
	for k := range a.Header {
		h[strings.ToLower(k)] = a.Header.Get(k)
	}
	b, _ := json.Marshal(h)
	w.Header().Set("X-Status", strconv.Itoa(a.StatusCode))
	w.Header().Set("X-Headers", url.PathEscape(string(b)))
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Write(got)
}
