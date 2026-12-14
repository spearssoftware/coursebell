#!/usr/bin/env bash
# Frames raw simulator captures with a caption on the brand teal for the App
# Store. Captions must match the Screenshots section of
# docs/app-store-listing.md; the script stops if they drift.
#
# Usage: compose.sh <raw-dir>
# <raw-dir> holds iphone-N-*.png (1320x2868) and ipad-N-*.png (2064x2752),
# N = 1..6 in display order; raw/ holds the captures behind the current
# frames. Needs ImageMagick and rsvg-convert. Captions are
# set in Helvetica Bold, which rsvg-convert resolves on macOS.
set -euo pipefail
shopt -s nullglob

raw=${1:?usage: compose.sh <raw-dir>}
out=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

teal='#0F766E' # colors.primary in src/theme.ts
sigma=30       # shadow blur
# slug|caption line 1|caption line 2
shots=(
  'never-miss-a-bell|Never miss|a bell'
  'start-warning-end-bells|Start, warning,|and end bells'
  'set-your-week-once|Set your week|once'
  'every-period-your-way|Every period,|your way'
  'bell-sounds|12 bell|sounds'
  'share-qr-code|Share with|a QR code'
)

doc_captions=$(sed -n '/^## Screenshots/,/^## /s/^[0-9][0-9]*\. "\([^"]*\)".*/\1/p' \
  "$out/../app-store-listing.md")
our_captions=$(for shot in "${shots[@]}"; do
  IFS='|' read -r _ line1 line2 <<<"$shot"
  echo "$line1 $line2"
done)
if [[ $our_captions != "$doc_captions" ]]; then
  printf 'captions differ from docs/app-store-listing.md:\n%s\n--- doc:\n%s\n' \
    "$our_captions" "$doc_captions" >&2
  exit 1
fi

# device W H font line1-baseline line2-baseline shot-height shot-top radius
layouts=(
  'iphone 1320 2868 136 300 456 2180 580 110'
  'ipad 2064 2752 150 300 470 2000 600 56'
)

for layout in "${layouts[@]}"; do
  read -r device W H font y1 y2 sh top radius <<<"$layout"
  sw=$(( sh * W / H ))
  x=$(( (W - sw) / 2 ))
  mkdir -p "$out/$device"

  for i in "${!shots[@]}"; do
    n=$((i + 1))
    matches=("$raw/$device-$n-"*.png)
    if (( ${#matches[@]} != 1 )); then
      echo "need exactly one $raw/$device-$n-*.png, found ${#matches[@]}" >&2
      exit 1
    fi
    src=${matches[0]}
    size=$(magick identify -format '%wx%h' "$src")
    if [[ $size != "${W}x${H}" ]]; then
      echo "$src is $size, expected ${W}x${H}" >&2
      exit 1
    fi

    shot=${shots[$i]//&/&amp;}
    shot=${shot//</&lt;}
    IFS='|' read -r slug line1 line2 <<<"${shot//>/&gt;}"

    cat >"$tmp/bg.svg" <<SVG
<svg xmlns="http://www.w3.org/2000/svg" width="$W" height="$H">
  <rect width="100%" height="100%" fill="$teal"/>
  <g font-family="Helvetica" font-weight="bold" font-size="$font" fill="#FFFFFF" text-anchor="middle">
    <text x="$((W / 2))" y="$y1">$line1</text>
    <text x="$((W / 2))" y="$y2">$line2</text>
  </g>
</svg>
SVG
    rsvg-convert "$tmp/bg.svg" -o "$tmp/bg.png"

    # Keep this as a separate file and pass: the 8-bit round trip is part of
    # the look, and merging the passes via mpr: changes pixels slightly.
    magick "$src" -resize "${sw}x${sh}!" \
      \( -size "${sw}x${sh}" xc:black -fill white \
         -draw "roundrectangle 0,0 $((sw - 1)),$((sh - 1)) $radius,$radius" \) \
      -alpha off -compose CopyOpacity -composite "$tmp/shot.miff"

    # -shadow pads each side by 2*sigma, so offset the shadow by that.
    magick "$tmp/bg.png" \
      \( "$tmp/shot.miff" -background black -shadow "35x$sigma+0+0" \) \
      -geometry "+$((x - 2 * sigma))+$((top - 2 * sigma + 24))" -compose Over -composite \
      "$tmp/shot.miff" -geometry "+$x+$top" -composite \
      -background "$teal" \
      -define png:color-type=2 -define png:exclude-chunks=date,time \
      "$out/$device/$(printf %02d "$n")-$slug.png"
  done
done
