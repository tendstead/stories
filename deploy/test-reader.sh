#!/bin/bash
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
pid=
cleanup() {
  if [[ -n $pid ]]; then kill "$pid" || true; wait "$pid" || true; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
cd "$tmp"
mkdir -p root/demo
echo example >root/demo/index.html
echo private >root/demo/draft.txt
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost -addext subjectAltName=IP:127.0.0.1 -keyout privkey.pem -out fullchain.pem 2>/dev/null
echo "reader:$(openssl passwd -6 synthetic)" >readers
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
sed -e "s|/var/lib/stories-auth|$tmp|g;s|/etc/stories|$tmp|g;s|/srv/stories|$tmp/root|g;s|listen 443|listen 127.0.0.1:18443|" "$here/reader.conf" >>nginx.conf
echo '}' >>nginx.conf
"${NGINX_BIN:-nginx}" -p "$tmp" -e stderr -c "$tmp/nginx.conf" -g 'daemon off;' &
pid=$!
sleep 0.4
kill -0 "$pid"
check() {
  local expected=$1 path=$2
  shift 2
  result=$(curl --noproxy '*' -sS --cacert fullchain.pem -o response -w '%{http_code}' "$@" "https://127.0.0.1:18443/$path")
  echo "$path $result"
  test "$result" = "$expected"
}
check 401 demo/index.html
check 401 demo/index.html -u reader:incorrect
check 200 demo/index.html -u reader:synthetic
cmp response root/demo/index.html
check 404 demo/draft.txt -u reader:synthetic
check 403 demo/index.html -u reader:synthetic -X POST
