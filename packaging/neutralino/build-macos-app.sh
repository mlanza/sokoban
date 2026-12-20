#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd "$script_dir/../.." && pwd)"
app_name="Sokoban"
neu_cmd=(npx -y @neutralinojs/neu@11.8.0)
stage_dir="$(mktemp -d)"
stage_resources="$stage_dir/resources"
bundle_dir="$repo_root/dist/$app_name.app"
binary_src="$stage_dir/dist/sokoban/sokoban-mac_universal.app"
resource_src="$stage_dir/dist/sokoban/resources.neu"
icon_png="$repo_root/images/appIcon.png"

make_icns() {
  local png="$1"
  local icns="$2"
  local workdir
  workdir="$(mktemp -d)"
  local iconset="$workdir/$app_name.iconset"
  mkdir -p "$iconset"

  for size in 16 32 128 256 512; do
    sips -z "$size" "$size" "$png" --out "$iconset/icon_${size}x${size}.png" >/dev/null
    sips -z "$((size * 2))" "$((size * 2))" "$png" --out "$iconset/icon_${size}x${size}@2x.png" >/dev/null
  done

  iconutil -c icns "$iconset" -o "$icns" >/dev/null
}

mkdir -p "$stage_resources/icons"
cp "$script_dir/index.html" "$stage_resources/index.html"
cp -R "$repo_root/fonts" "$stage_resources/"
cp "$repo_root/main.css" "$stage_resources/"
cp -R "$repo_root/images" "$stage_resources/"
cp -R "$repo_root/libs" "$stage_resources/"
cp -R "$repo_root/sok" "$stage_resources/"
mkdir -p "$stage_resources/audio"
cp "$repo_root"/audio/*.wav "$stage_resources/audio/"
cp "$icon_png" "$stage_resources/icons/appIcon.png"

cp "$repo_root/main.js" "$stage_resources/web-main.js"
cp "$script_dir/main.js" "$stage_resources/main.js"
mkdir -p "$stage_resources/level-data"
cp "$repo_root"/level-data/*.sok "$stage_resources/level-data/"
mkdir -p "$stage_resources/js"
npm install --prefix "$stage_dir" --no-save @neutralinojs/lib@6.11.0 >/dev/null
cp "$stage_dir/node_modules/@neutralinojs/lib/dist/neutralino.js" "$stage_resources/js/neutralino.js"
cp "$script_dir/neutralino.config.json" "$stage_dir/neutralino.config.json"

cd "$stage_dir"
"${neu_cmd[@]}" update
"${neu_cmd[@]}" build --clean --release --macos-bundle --config-file neutralino.config.json

rm -rf "$bundle_dir"
mkdir -p "$bundle_dir/Contents/MacOS" "$bundle_dir/Contents/Resources"
cp "$binary_src" "$bundle_dir/Contents/MacOS/$app_name"
cp "$resource_src" "$bundle_dir/Contents/MacOS/resources.neu"
mkdir -p "$bundle_dir/Contents/MacOS/level-data"
cp "$repo_root"/level-data/*.sok "$bundle_dir/Contents/MacOS/level-data/"
make_icns "$icon_png" "$bundle_dir/Contents/Resources/icon.icns"

cat > "$bundle_dir/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
    <key>CFBundleDevelopmentRegion</key>
    <string>en</string>
    <key>CFBundleExecutable</key>
    <string>$app_name</string>
    <key>CFBundleIconFile</key>
    <string>icon.icns</string>
    <key>CFBundleIdentifier</key>
    <string>com.mlanza.sokoban</string>
    <key>CFBundleInfoDictionaryVersion</key>
    <string>6.0</string>
    <key>CFBundleName</key>
    <string>$app_name</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleShortVersionString</key>
    <string>0.1.0</string>
    <key>CFBundleVersion</key>
    <string>0.1.0</string>
    <key>LSMinimumSystemVersion</key>
    <string>10.13.0</string>
    <key>NSHighResolutionCapable</key>
    <true/>
  </dict>
</plist>
EOF

chmod +x "$bundle_dir/Contents/MacOS/$app_name"
echo "$bundle_dir"
