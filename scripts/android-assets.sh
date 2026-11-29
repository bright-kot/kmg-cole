#!/bin/sh
# Après « npx cap add android » (CI) : icône KMG École, écran de démarrage, numéro de version.
# Usage : sh scripts/android-assets.sh <versionCode>
set -e
CODE="${1:-1}"
RES=android/app/src/main/res
ICON=public/icon-512.png
BG="#f7f4ec"
command -v convert >/dev/null || { sudo apt-get update -qq && sudo apt-get install -y -qq imagemagick; }

# Icônes classiques (pas d'icône adaptative : on garde exactement le dessin de l'école).
rm -rf "$RES/mipmap-anydpi-v26"
for pair in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
  d=${pair%%:*}; s=${pair##*:}
  mkdir -p "$RES/mipmap-$d"
  convert "$ICON" -resize "${s}x${s}" "$RES/mipmap-$d/ic_launcher.png"
  convert "$ICON" -resize "${s}x${s}" \( +clone -alpha extract -fill black -colorize 100 -fill white -draw "circle $((s/2)),$((s/2)) $((s/2)),0" \) -alpha off -compose CopyOpacity -composite "$RES/mipmap-$d/ic_launcher_round.png"
  convert "$ICON" -resize "${s}x${s}" "$RES/mipmap-$d/ic_launcher_foreground.png"
done

# Écran de démarrage : l'icône au centre sur le fond de l'application (remplace le logo Capacitor).
find "$RES" -name "splash.png" | while read -r f; do
  size=$(identify -format "%wx%h" "$f")
  w=${size%x*}; h=${size#*x}
  m=$(( w < h ? w : h )); i=$(( m * 35 / 100 ))
  convert -size "${w}x${h}" "xc:$BG" \( "$ICON" -resize "${i}x${i}" \) -gravity center -composite "$f"
done

# Version : 1.0.<code>, versionCode = <code> (doit augmenter à chaque nouvel APK).
sed -i -E "s/versionCode [0-9]+/versionCode $CODE/; s/versionName \"[^\"]*\"/versionName \"1.0.$CODE\"/" android/app/build.gradle
grep -E "versionCode|versionName|applicationId" android/app/build.gradle
