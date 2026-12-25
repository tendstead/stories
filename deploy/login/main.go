package main

import (
	"crypto/rand"
	_ "embed"
	"encoding/base64"
	"html/template"
	"log"
	"net"
	"net/http"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/sergeymakinen/go-crypt/sha512"
)

//go:embed login.html
var page string
var form = template.Must(template.New("login").Parse(page))
var story = regexp.MustCompile("^/[a-f0-9-]{36}/index[.]html$")

const cookie = "__Host-stories"

type session struct {
	hash  string
	until time.Time
}
type login struct {
	file     string
	mu       sync.Mutex
	sessions map[string]session
	check    sync.Mutex
}

func (l *login) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	raw, err := os.ReadFile(l.file)
	hash, ok := strings.CutPrefix(strings.TrimSpace(string(raw)), "reader:")
	if err != nil || !ok || !strings.HasPrefix(hash, "$6$") {
		w.WriteHeader(503)
		return
	}
	var token string
	if c, e := r.Cookie(cookie); e == nil {
		token = c.Value
	}
	if r.URL.Path == "/_session" {
		l.mu.Lock()
		s := l.sessions[token]
		l.mu.Unlock()
		if s.hash == hash && time.Now().Before(s.until) {
			w.WriteHeader(204)
		} else {
			w.WriteHeader(401)
		}
		return
	}
	if r.URL.Path != "/login" && r.URL.Path != "/logout" {
		http.NotFound(w, r)
		return
	}
	next := r.URL.Query().Get("next")
	if !story.MatchString(next) {
		next = "/"
	}
	render := func(code int, msg string) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(code)
		form.Execute(w, struct {
			Next, Error string
			Logout      bool
		}{next, msg, r.URL.Path == "/logout"})
	}
	if r.Method == "GET" || r.Method == "HEAD" {
		render(200, "")
		return
	}
	if r.Method != "POST" || r.Header.Get("Origin") != "https://"+r.Host {
		w.WriteHeader(403)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	if r.ParseForm() != nil {
		w.WriteHeader(400)
		return
	}
	c := &http.Cookie{Name: cookie, Path: "/", Secure: true, HttpOnly: true, SameSite: http.SameSiteLaxMode}
	if r.URL.Path == "/logout" {
		l.mu.Lock()
		delete(l.sessions, token)
		l.mu.Unlock()
		c.MaxAge = -1
		http.SetCookie(w, c)
		http.Redirect(w, r, "/login", 303)
		return
	}
	password := r.PostForm.Get("password")
	if len(password) == 0 || len(password) >= 512 || strings.ContainsRune(password, 0) {
		render(400, "Bitte prüfe dein Passwort.")
		return
	}
	// One verification at a time bounds CPU usage on a single-core Pi.
	if !l.check.TryLock() {
		render(429, "Bitte versuche es gleich noch einmal.")
		return
	}
	defer l.check.Unlock()
	if sha512.Check(hash, password) != nil {
		render(403, "Das Passwort stimmt nicht. Bitte versuche es erneut.")
		return
	}
	lifetime := 12 * time.Hour
	if r.PostForm.Get("remember") == "yes" {
		lifetime = 30 * 24 * time.Hour
		c.MaxAge = int(lifetime.Seconds())
	}
	var b [32]byte
	rand.Read(b[:])
	c.Value = base64.RawURLEncoding.EncodeToString(b[:])
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.sessions, token)
	for k, s := range l.sessions {
		if time.Now().After(s.until) || s.hash != hash {
			delete(l.sessions, k)
		}
	}
	if len(l.sessions) >= 4096 {
		render(503, "Bitte versuche es später erneut.")
		return
	}
	l.sessions[c.Value] = session{hash, time.Now().Add(lifetime)}
	http.SetCookie(w, c)
	http.Redirect(w, r, next, 303)
}

func main() {
	dir := "/run/stories-login/http.sock"
	file := "/var/lib/stories-auth/readers"
	if len(os.Args) == 3 {
		dir, file = os.Args[1], os.Args[2]
	}
	if err := os.Remove(dir); err != nil && !os.IsNotExist(err) {
		log.Fatal(err)
	}
	listener, err := net.Listen("unix", dir)
	if err != nil {
		log.Fatal(err)
	}
	if err = os.Chmod(dir, 0660); err != nil {
		log.Fatal(err)
	}
	server := http.Server{Handler: &login{file: file, sessions: make(map[string]session)}, ReadTimeout: 10 * time.Second, WriteTimeout: 20 * time.Second, MaxHeaderBytes: 16384}
	log.Fatal(server.Serve(listener))
}
