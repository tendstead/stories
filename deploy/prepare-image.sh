#!/bin/bash
# Works only with the pinned Raspberry Pi OS Lite 32-bit image. Never opens a device.
set -euo pipefail
umask 077
if [[ $# != 3 ]]; then
  echo "Usage: $0 base.img.xz admin.pub new-output-directory" >&2
  exit 2
fi
base=$1
key=$2
out=$3
expected=d9ead21a4e8d4109a37811b0a84594fc3c0dc095805943cc6a958d0da79a6dee
[[ -f $base && -f $key ]]
test "$(sha256sum <"$base" | cut -d' ' -f1)" = "$expected"
read -r kind data _ <"$key"
[[ $kind == ssh-ed25519 && $data =~ ^[A-Za-z0-9+/]+=*$ ]]
ssh-keygen -lf "$key" >/dev/null
mkdir -m 700 -- "$out"
xz -dc -- "$base" >"$out/gutenberg.img"
cat >"$out/user-data" <<CONFIG
#cloud-config
hostname: gutenberg
manage_etc_hosts: true
enable_ssh: true
ssh_pwauth: false
disable_root: true
users:
  - name: publisher
    shell: /bin/bash
    lock_passwd: true
    sudo: ["ALL=(ALL) NOPASSWD:ALL"]
    ssh_authorized_keys:
      - $kind $data
write_files:
  - path: /etc/ssh/sshd_config.d/00-stories.conf
    permissions: '0644'
    content: |
      PermitRootLogin no
      PasswordAuthentication no
      KbdInteractiveAuthentication no
      AuthenticationMethods publickey
      AllowUsers publisher
CONFIG
boot="$out/gutenberg.img@@8388608"
mcopy -o -i "$boot" "$out/user-data" ::user-data
mtype -i "$boot" ::user-data | cmp - "$out/user-data"

# Ship a single Imager-compatible file. Verify against the customized image,
# keeping user-data, the base archive and build intermediates out of the bundle.
(
  cd -- "$out"
  gzip -1 -n -c gutenberg.img > gutenberg.img.gz.part
  gzip -dc gutenberg.img.gz.part | cmp - gutenberg.img
  mv gutenberg.img.gz.part gutenberg.img.gz
  sha256sum gutenberg.img.gz > gutenberg.img.gz.sha256
)
