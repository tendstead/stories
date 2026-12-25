package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestSessionLifetime(t *testing.T) {
	f := t.TempDir() + "/readers"
	hash := "$6$synthetic"
	if err := os.WriteFile(f, []byte("reader:"+hash+"\n"), 0600); err != nil {
		t.Fatal(err)
	}
	l := &login{file: f, sessions: map[string]session{
		"valid":   {hash, time.Now().Add(time.Hour)},
		"expired": {hash, time.Now().Add(-time.Hour)},
		"changed": {"$6$previous", time.Now().Add(time.Hour)},
	}}
	for token, want := range map[string]int{"valid": 204, "expired": 401, "changed": 401, "unknown": 401} {
		r := httptest.NewRequest("GET", "https://example.org/_session", nil)
		r.AddCookie(&http.Cookie{Name: cookie, Value: token})
		w := httptest.NewRecorder()
		l.ServeHTTP(w, r)
		if w.Code != want {
			t.Errorf("%s returned %d", token, w.Code)
		}
	}
}

func TestLoginPage(t *testing.T) {
	f := t.TempDir() + "/readers"
	l := &login{file: f}
	r := httptest.NewRequest("GET", "https://example.org/login?next=//elsewhere.example", nil)
	w := httptest.NewRecorder()
	l.ServeHTTP(w, r)
	if w.Code != 503 {
		t.Fatal("missing credential must fail closed")
	}
	if err := os.WriteFile(f, []byte("reader:$6$synthetic\n"), 0600); err != nil {
		t.Fatal(err)
	}
	w = httptest.NewRecorder()
	l.ServeHTTP(w, r)
	if w.Code != 200 || w.Header().Get("WWW-Authenticate") != "" || strings.Contains(w.Body.String(), "elsewhere.example") || !strings.Contains(w.Body.String(), `type="password"`) {
		t.Fatal("expected a local password form")
	}
}
