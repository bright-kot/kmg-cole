#!/bin/sh
# Termux (Android) + proot : le Node de Termux refuse de charger un module natif (.node) dont le
# chemin passe par /tmp (« not accessible for the namespace »). On déplace ces modules dans le
# dossier personnel de Termux et on laisse un lien symbolique : Node suit le lien, le chemin réel
# est alors autorisé. À relancer après chaque `npm install`. Sans effet ailleurs qu'Android.
set -e
[ "$(node -p process.platform)" = "android" ] || exit 0
DEST="${KMG_NATIVE_DIR:-/data/data/com.termux/files/home/.kmg-native}"
cd "$(dirname "$0")/.."
mkdir -p "$DEST"
for dir in $(find node_modules -maxdepth 2 -type d -name "*android-arm64*"); do
  [ -L "$dir" ] && continue
  target="$DEST/$(echo "$dir" | tr '/' '_')"
  rm -rf "$target"
  mv "$dir" "$target"
  ln -s "$target" "$dir"
  echo "lié : $dir"
done
