#!/bin/bash
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
pid=
login_pid=
cleanup() {
  if [[ -n $login_pid ]]; then kill "$login_pid" || true; wait "$login_pid" || true; fi
  if [[ -n $pid ]]; then kill "$pid" || true; wait "$pid" || true; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
if [[ -z ${LOGIN_BIN:-} ]]; then
  LOGIN_BIN="$tmp/login"
  (cd "$here/login" && go build -o "$LOGIN_BIN" .)
fi
cd "$tmp"
mkdir -p root/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa
echo example >root/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/index.html
echo private >root/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/draft.txt
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost -addext subjectAltName=IP:127.0.0.1 -keyout privkey.pem -out fullchain.pem 2>/dev/null
echo "reader:$(openssl passwd -6 synthetic)" >readers
echo catalog >root/index.html
"$LOGIN_BIN" "$tmp/login.sock" "$tmp/readers" &
login_pid=$!
cat >nginx.conf <<END
events {}
pid $tmp/nginx.pid;
error_log stderr crit;
http {
types { text/html html; }
client_body_temp_path $tmp/client;
proxy_temp_path $tmp/proxy;
fastcgi_temp_path $tmp/fcgi;
uwsgi_temp_path $tmp/uwsgi;
scgi_temp_path $tmp/scgi;
END
sed -e "s|/var/lib/stories-auth|$tmp|g;s|/etc/stories|$tmp|g;s|/run/stories-login/http.sock|$tmp/login.sock|g;s|/srv/stories|$tmp/root|g;s|listen 443|listen 127.0.0.1:18443|" "$here/reader.conf" >>nginx.conf
echo '}' >>nginx.conf
"${NGINX_BIN:-nginx}" -p "$tmp" -e stderr -c "$tmp/nginx.conf" -g 'daemon off;' &
pid=$!
for _ in {1..50}; do
  kill -0 "$pid" "$login_pid"
  if curl --noproxy '*' -fs --cacert fullchain.pem -o /dev/null https://127.0.0.1:18443/login; then break; fi
  sleep 0.1
done
check() {
  local expected=$1 path=$2
  shift 2
  result=$(curl -D headers --noproxy '*' -sS --cacert fullchain.pem -o response -w '%{http_code}' "$@" "https://127.0.0.1:18443/$path")
  echo "$path $result"
  test "$result" = "$expected"
}
story=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/index.html
origin=https://127.0.0.1:18443
if [[ -n ${BROWSER_CHECK:-} ]]; then (cd "$here/.." && node "$BROWSER_CHECK"); sleep 2; fi
check 302 ""
grep -qi '^location: /login?next=/' headers
check 302 "$story"
grep -qi "^location: /login?next=/$story" headers
! grep -qi 'www-authenticate' headers
check 200 login
grep -q 'type="password"' response
check 401 actions.js
check 403 login -H "Origin: https://example.org" -d password=synthetic
check 403 login -H "Origin: $origin" -d password=wrong
check 303 "login?next=/$story" -H "Origin: $origin" -d 'password=synthetic&remember=yes' -c cookies
grep -qi "^location: /$story" headers
grep -qi 'Max-Age=2592000; HttpOnly; Secure; SameSite=Lax' headers
check 200 "$story" -b cookies
cmp response root/"$story"
check 200 "" -b cookies
grep -q catalog response
check 404 demo/draft.txt -b cookies
check 403 "$story" -b cookies -X POST
check 303 logout -b cookies -H "Origin: $origin" -d ""
check 302 "$story" -b cookies
check 303 login -H "Origin: $origin" -d password=synthetic -c cookies
echo "reader:$(openssl passwd -6 replacement)" >readers
check 302 "$story" -b cookies
